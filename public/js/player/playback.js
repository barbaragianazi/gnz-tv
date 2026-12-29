// Decide O QUE tocar. Dois modos:
//   'tv'     -> segue a programação calculada pelo relógio
//   'demand' -> o usuário escolheu um vídeo; a grade original não muda
import { programAt } from '../core/schedule.js';
import { STATE, ERROR_TEXT } from './youtube-player.js';

const START_WATCHDOG = 8000;  // sem iniciar após esse tempo: orienta o usuário
const ERROR_SKIP_DELAY = 2500;
const FAILED_TTL = 10 * 60000;  // depois disso, um vídeo com erro ganha nova chance
const NEAR_END = 3;           // não sintoniza nos últimos segundos de um vídeo
export const DRIFT_LIMIT = 15; // segundos fora da grade antes de avisar

export class Playback extends EventTarget {
  constructor({ now = () => Date.now(), log = () => {} } = {}) {
    super();
    this.now = now;
    this.log = log;
    this.player = null;
    this.mode = 'tv';
    this.channel = null;
    this.index = 0;
    this.slotStart = null;   // horário de grade do vídeo atual (modo TV)
    this.playerState = STATE.UNSTARTED;
    this.notice = null;      // { type, text }
    this.muted = false;
    this.suspended = false;  // player fora da tela: não pode tocar
    this.failed = new Map();  // id -> até quando evitar
    this.retried = null;     // vídeo que já ganhou uma segunda tentativa
    this.loadedAt = 0;
    this.started = false;
  }

  get video() { return this.channel ? this.channel.videos[this.index] || null : null; }
  get isPlaying() { return this.playerState === STATE.PLAYING || this.playerState === STATE.BUFFERING; }

  /** Aviso que precisa ficar à vista. O de som bloqueado não: o vídeo está tocando. */
  get hasProblem() { return !!this.notice && this.notice.type !== 'muted'; }

  /** Segundos de atraso (+) ou adiantamento (-) em relação à grade. */
  get drift() {
    if (this.mode !== 'tv' || this.slotStart === null || !this.player || !this.started) return 0;
    return (this.now() - this.slotStart) / 1000 - this.player.getTime();
  }

  hasFailed(id) { return this.failed.get(id) > this.now(); }

  emit() { this.dispatchEvent(new Event('change')); }

  attach(player) {
    this.player = player;
    if (!this.channel) return;
    // Um vídeo escolhido antes de o player ficar pronto continua valendo.
    if (this.mode === 'demand') this.load(this.index, 0, null);
    else this.tune(this.channel);
  }

  // ---- Ações -------------------------------------------------------------

  /** Sintoniza um canal no ponto em que a programação está agora. */
  tune(channel) {
    this.channel = channel;
    this.mode = 'tv';
    let program = channel && programAt(channel.videos, this.now(), channel.anchor);
    if (!program) {
      this.clearTimers();
      this.notice = null;
      this.started = false;
      if (this.player) this.player.stop();
      return this.emit();
    }
    if (program.end - this.now() < NEAR_END * 1000) {
      program = { ...programAt(channel.videos, program.end, channel.anchor), offset: 0 };
    }
    if (this.hasFailed(program.video.id)) return this.playSubstitute(program.index);
    this.load(program.index, program.offset, program.start);
  }

  /** Troca os dados do canal atual sem interromper o vídeo, se ele ainda existir. */
  replaceChannel(channel) {
    const current = this.video && this.video.id;
    // O mesmo vídeo pode aparecer várias vezes: prefere a posição da grade.
    const program = programAt(channel.videos, this.now(), channel.anchor);
    const index = program && program.video.id === current ? program.index : channel.videos.findIndex((v) => v.id === current);
    if (index < 0) return this.tune(channel);
    this.channel = channel;
    this.index = index;
    this.emit();
  }

  returnToSchedule() { if (this.channel) this.tune(this.channel); }

  /** Vídeo escolhido pelo usuário, sempre desde o início. */
  playOnDemand(channel, index) {
    this.channel = channel;
    this.mode = 'demand';
    this.failed.delete(channel.videos[index].id); // pedido explícito: tenta de novo
    this.load(index, 0, null);
  }

  step(delta) {
    if (!this.channel || !this.channel.videos.length) return;
    const total = this.channel.videos.length;
    this.playOnDemand(this.channel, (this.index + delta + total) % total);
  }

  togglePlay() {
    if (!this.player || !this.channel) return;
    if (this.isPlaying && this.started) this.player.pause();
    else if (this.started) this.player.play();
    else this.reload(); // travou antes de começar: play() sozinho não resolve
  }

  reload() {
    if (this.mode === 'tv') this.tune(this.channel);
    else this.load(this.index, this.player.getTime(), null);
  }

  toggleMute() {
    if (!this.player) return;
    if (this.muted) this.player.unmute();
    else this.player.mute();
    this.muted = !this.muted;
    if (this.notice && this.notice.type === 'muted') this.notice = null;
    this.emit();
  }

  /**
   * O som também muda pelo botão do próprio YouTube: aí o aviso já não vale.
   * O player demora a confirmar o mute(), então só conta depois de confirmado.
   */
  syncMuted(muted) {
    this.muted = !!muted;
    if (muted) this.muteConfirmed = true;
    if (muted || !this.muteConfirmed || !this.notice || this.notice.type !== 'muted') return;
    this.notice = null;
    this.emit();
  }

  /** O YouTube não permite reprodução automática com o player escondido. */
  suspend() {
    if (this.suspended) return;
    this.suspended = true;
    this.resumeOnReturn = this.isPlaying || !this.started;
    this.clearTimers();
    if (this.player) this.player.pause();
  }

  resume() {
    if (!this.suspended) return;
    this.suspended = false;
    if (!this.player || !this.channel) return;
    if (this.pendingLoad) this.load(...this.pendingLoad);
    else if (!this.resumeOnReturn) return;
    else if (this.mode === 'tv') this.tune(this.channel);
    else this.player.play();
  }

  // ---- Interno -----------------------------------------------------------

  clearTimers() {
    clearTimeout(this.watchdog);
    clearTimeout(this.skipTimer);
  }

  load(index, offset, slotStart) {
    this.clearTimers();
    this.index = index;
    this.slotStart = slotStart;
    this.notice = null;
    this.started = false;
    this.playerState = STATE.UNSTARTED;
    this.pendingLoad = null;
    if (this.suspended) {
      // Guarda a intenção; em modo TV o ponto certo é recalculado na volta.
      if (this.mode === 'demand') this.pendingLoad = [index, offset, slotStart];
      this.resumeOnReturn = true;
    } else if (this.player) {
      this.loadedAt = this.now();
      this.log('player', `carregar ${this.video.id} em ${Math.round(offset)}s (${this.mode})`);
      this.player.load(this.video.id, offset);
      this.watchdog = setTimeout(() => {
        if (this.started) return;
        this.notice = { type: 'blocked', text: 'O vídeo ainda não começou. Selecione Reproduzir.' };
        this.log('player', 'sem início após 8s');
        this.emit();
      }, START_WATCHDOG);
    }
    this.emit();
  }

  /** Vídeo no ar indisponível: toca o próximo que funcione, até a grade avançar. */
  playSubstitute(index) {
    const { videos } = this.channel;
    for (let i = 1; i <= videos.length; i++) {
      const next = (index + i) % videos.length;
      if (!this.hasFailed(videos[next].id)) return this.load(next, 0, null);
    }
    this.clearTimers();
    this.notice = { type: 'error', text: 'Nenhum vídeo deste canal pôde ser reproduzido. Escolha outro canal.' };
    this.emit();
  }

  // ---- Eventos vindos do player ------------------------------------------

  handleState(state) {
    // Um "finalizado" logo após carregar pertence ao vídeo anterior.
    if (state === STATE.ENDED && !this.started && this.now() - this.loadedAt < 1500) return;
    this.playerState = state;
    if (state === STATE.PLAYING) {
      if (this.suspended) return this.player.pause();
      if (!this.started) this.checkDuration();
      this.started = true;
      clearTimeout(this.watchdog);
      if (this.notice && this.notice.type !== 'muted') this.notice = null;
    }
    if (state === STATE.ENDED) return this.handleEnded();
    this.emit();
  }

  handleEnded() {
    if (this.suspended || !this.channel) return;
    const next = (this.index + 1) % this.channel.videos.length;
    if (this.mode === 'demand') return this.load(next, 0, null);
    const program = programAt(this.channel.videos, this.now(), this.channel.anchor);
    // Acabou antes do fim do seu horário (duração errada no JSON ou usuário
    // adiantou o vídeo): recarregar o mesmo ponto criaria um ciclo sem fim.
    if (program && program.start === this.slotStart) {
      this.log('player', 'terminou antes do horário da grade; tocando o próximo');
      return this.load(next, 0, program.end);
    }
    this.tune(this.channel);
  }

  handleError(code) {
    clearTimeout(this.watchdog);
    const reason = ERROR_TEXT[code] || 'erro desconhecido';
    this.log('erro', `YouTube ${code}: ${reason} (${this.video ? this.video.id : '-'})`);
    if (code === 153) { // afeta todos os vídeos: pular não resolve
      this.notice = { type: 'error', text: `Erro 153: ${reason}. Abra o site por http(s), não como arquivo.` };
      return this.emit();
    }
    if (!this.video) return;
    clearTimeout(this.skipTimer);
    // O erro 5 costuma ser passageiro (rede, recusa momentânea do YouTube).
    if (code === 5 && this.retried !== this.video.id) {
      this.retried = this.video.id;
      this.notice = { type: 'error', text: `Erro 5: ${reason}. Tentando novamente.` };
      this.skipTimer = setTimeout(() => this.reload(), ERROR_SKIP_DELAY);
      return this.emit();
    }
    this.failed.set(this.video.id, this.now() + FAILED_TTL);
    this.notice = { type: 'error', text: `Erro ${code}: ${reason}. Passando para o próximo vídeo.` };
    const failedIndex = this.index;
    this.skipTimer = setTimeout(() => this.playSubstitute(failedIndex), ERROR_SKIP_DELAY);
    this.emit();
  }

  handleAutoplayBlocked() {
    this.log('player', 'autoplay com som bloqueado; tentando sem som');
    this.player.mute();
    this.muted = true;
    this.muteConfirmed = false;
    this.notice = { type: 'muted', text: 'Ativar som' };
    this.player.play();
    this.emit();
  }

  checkDuration() {
    const real = this.player.getDuration();
    if (real && this.video && Math.abs(real - this.video.duration) > 2) {
      this.log('erro', `duração divergente em ${this.video.id}: JSON ${this.video.duration}s, real ${Math.round(real)}s`);
    }
  }
}
