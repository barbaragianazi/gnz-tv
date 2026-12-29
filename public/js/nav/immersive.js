// Temporizador de inatividade. Não conhece a interface: avisa por onChange.
export class ImmersiveTimer {
  constructor({ delay = 5000, canCollapse, onChange }) {
    Object.assign(this, { delay, canCollapse, onChange, active: false, deadline: 0, lastSource: '-' });
  }

  /** Interação real. Retorna true se a interface estava recolhida. */
  activity(source) {
    this.lastSource = source;
    const wasActive = this.active;
    if (wasActive) { this.active = false; this.onChange(false); }
    this.arm();
    return wasActive;
  }

  arm() {
    clearTimeout(this.timer);
    this.deadline = Date.now() + this.delay;
    this.timer = setTimeout(() => {
      if (this.canCollapse()) this.collapse();
      else this.arm();
    }, this.delay);
  }

  collapse() {
    clearTimeout(this.timer);
    if (this.active) return;
    this.active = true;
    this.onChange(true);
  }

  describe() {
    if (this.active) return `recolhida (última interação: ${this.lastSource})`;
    const left = Math.max(0, (this.deadline - Date.now()) / 1000).toFixed(1);
    return `${left}s restantes${this.canCollapse() ? '' : ', recolhimento impedido agora'} (última: ${this.lastSource})`;
  }
}
