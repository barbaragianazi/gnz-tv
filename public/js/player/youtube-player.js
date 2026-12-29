// Camada fina sobre a YouTube IFrame Player API oficial.
const API_URL = 'https://www.youtube.com/iframe_api';
const API_TIMEOUT = 15000;

export const STATE = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };
export const STATE_NAMES = { '-1': 'não iniciado', 0: 'finalizado', 1: 'reproduzindo', 2: 'pausado', 3: 'carregando', 5: 'pronto' };

export const ERROR_TEXT = {
  2: 'ID de vídeo inválido',
  5: 'erro no player HTML5',
  100: 'vídeo removido ou privado',
  101: 'o YouTube não permite tocar este vídeo fora do site dele',
  150: 'o YouTube não permite tocar este vídeo fora do site dele',
  153: 'o YouTube não recebeu a identificação do site (cabeçalho Referer)',
};

function loadApi() {
  return new Promise((resolve, reject) => {
    if (window.YT && window.YT.Player) return resolve(window.YT);
    const script = document.createElement('script');
    const timer = setTimeout(() => failed('tempo esgotado'), API_TIMEOUT);
    const failed = (reason) => {
      clearTimeout(timer);
      script.remove();
      reject(new Error(`Não foi possível carregar o player do YouTube (${reason}).`));
    };
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timer);
      resolve(window.YT);
    };
    script.src = API_URL;
    script.onerror = () => failed('falha de rede ou bloqueador');
    document.head.append(script);
  });
}

export async function createYouTubePlayer(elementId, { onState, onError, onAutoplayBlocked }) {
  const YT = await loadApi();
  return new Promise((resolve) => {
    const player = new YT.Player(elementId, {
      width: '100%',
      height: '100%',
      playerVars: {
        autoplay: 1, controls: 1, disablekb: 1, fs: 1, playsinline: 1, rel: 0, hl: 'pt-BR',
        origin: location.origin,
      },
      events: {
        onReady: () => resolve({
          load: (videoId, startSeconds) => player.loadVideoById({ videoId, startSeconds }),
          play: () => player.playVideo(),
          pause: () => player.pauseVideo(),
          stop: () => player.stopVideo(),
          mute: () => player.mute(),
          unmute: () => { player.unMute(); if (player.getVolume() === 0) player.setVolume(100); },
          isMuted: () => player.isMuted(),
          getTime: () => player.getCurrentTime() || 0,
          getDuration: () => player.getDuration() || 0,
          getState: () => player.getPlayerState(),
          getIframe: () => player.getIframe(),
        }),
        onStateChange: (event) => onState(event.data),
        onError: (event) => onError(event.data),
        onAutoplayBlocked: () => onAutoplayBlocked(),
      },
    });
  });
}
