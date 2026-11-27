// HTMLAudio fallback for offline installs where the optional Howler package is absent.
export class Howl {
  constructor({
    src,
    volume = 1,
    loop = false
  }) {
    this.element = new Audio(src[0]);
    this.element.loop = loop;
    this.element.volume = volume;
  }
  play() {
    this.element.currentTime = 0;
    this.element.play().catch(() => {});
  }
  volume(value) {
    this.element.volume = Math.max(0, Math.min(value, 1));
  }
  mute(value) {
    this.element.muted = value;
  }
}
