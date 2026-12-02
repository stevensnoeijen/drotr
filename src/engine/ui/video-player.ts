import { Container, Sprite, Texture, VideoSource } from 'pixi.js';

/** Where a `srcW` x `srcH` picture goes to fit inside `boxW` x `boxH` without cropping, centred. */
export function containRect(
  srcW: number,
  srcH: number,
  boxW: number,
  boxH: number
) {
  if (srcW <= 0 || srcH <= 0) return { x: 0, y: 0, w: boxW, h: boxH };
  const s = Math.min(boxW / srcW, boxH / srcH);
  const w = srcW * s;
  const h = srcH * s;
  return { x: (boxW - w) / 2, y: (boxH - h) / 2, w, h };
}

/** Position in a list of videos; `advance` moves on and says whether one is left. */
export class Playlist {
  index = 0;

  constructor(readonly items: readonly string[]) {}

  get current(): string | undefined {
    return this.items[this.index];
  }

  get done() {
    return this.index >= this.items.length;
  }

  /** Moves to the next item; false when the list is finished. */
  advance(): boolean {
    if (!this.done) this.index++;
    return !this.done;
  }
}

export interface VideoPlayerOptions {
  /** Box the video is fitted into. */
  width: number;
  height: number;
  /** Called once the last video ends or is skipped. */
  onDone: () => void;
  /** Called when the browser refuses to play a video at all. */
  onBlocked?: () => void;
  /** Called when a new video starts. */
  onVideo?: (index: number) => void;
  volume?: number;
}

/**
 * Plays a list of videos (WebM) in a box on the stage, one after the other.
 * Nothing plays until `start()` (browsers only allow sound after a user
 * gesture); `skip()` moves to the next video. If the browser refuses sound
 * the video plays muted; if it refuses the video, `onBlocked` is called and
 * the player waits for a skip.
 */
export class VideoPlayer extends Container {
  private list: Playlist = new Playlist([]);
  private sprite: Sprite | null = null;
  private video: HTMLVideoElement | null = null;
  /** Removes the current video's listeners. */
  private unlisten: AbortController | null = null;
  private running = false;
  private finished = false;

  constructor(private readonly o: VideoPlayerOptions) {
    super();
  }

  /** Sets the videos to play; an empty list finishes at once. */
  load(urls: readonly string[]) {
    this.list = new Playlist(urls);
    this.finished = false;
    if (this.list.done) this.finish();
    else if (this.running) this.open();
  }

  get started() {
    return this.running;
  }

  get index() {
    return this.list.index;
  }

  /** Starts playing (also allowed before `load`). */
  start() {
    if (this.running) return;
    this.running = true;
    if (!this.list.done) this.open();
  }

  /** Ends the current video and moves to the next one (or finishes). */
  skip() {
    if (this.finished || this.list.done) return;
    this.close();
    if (this.list.advance()) {
      if (this.running) this.open();
    } else {
      this.finish();
    }
  }

  override destroy(options?: Parameters<Container['destroy']>[0]) {
    this.close();
    super.destroy(options);
  }

  private finish() {
    if (this.finished) return;
    this.finished = true;
    this.o.onDone();
  }

  private open() {
    const url = this.list.current;
    if (!url) return;
    this.close();
    const v = document.createElement('video');
    v.preload = 'auto';
    v.playsInline = true;
    v.src = url;
    const off = new AbortController();
    const on = { signal: off.signal };
    v.addEventListener('ended', () => this.skip(), on);
    v.addEventListener('error', () => this.skip(), on);
    v.addEventListener('loadedmetadata', () => this.fit(), on);
    this.unlisten = off;
    this.video = v;
    const source = new VideoSource({
      resource: v,
      autoPlay: false,
      autoLoad: false,
    });
    // A failed load also fires the element's 'error', handled above.
    source.load().catch(() => undefined);
    const sprite = new Sprite(new Texture({ source }));
    sprite.visible = false;
    this.sprite = sprite;
    this.addChild(sprite);
    this.o.onVideo?.(this.list.index);
    void this.play(v);
  }

  private async play(v: HTMLVideoElement) {
    v.muted = false;
    v.volume = this.o.volume ?? 1;
    try {
      await v.play();
    } catch {
      if (this.video !== v) return;
      v.muted = true;
      try {
        await v.play();
      } catch {
        if (this.video === v) this.o.onBlocked?.();
      }
    }
  }

  private fit() {
    const v = this.video;
    const s = this.sprite;
    if (!v || !s) return;
    const r = containRect(
      v.videoWidth,
      v.videoHeight,
      this.o.width,
      this.o.height
    );
    s.position.set(r.x, r.y);
    // Scaled from the video's own size: the texture takes that size once Pixi has loaded it.
    s.scale.set(r.w / v.videoWidth, r.h / v.videoHeight);
    s.visible = true;
  }

  private close() {
    const v = this.video;
    if (v) {
      this.video = null;
      this.unlisten?.abort();
      this.unlisten = null;
      v.pause();
      v.removeAttribute('src');
      v.load();
    }
    const s = this.sprite;
    if (s) {
      this.sprite = null;
      s.destroy({ texture: true, textureSource: true });
    }
  }
}
