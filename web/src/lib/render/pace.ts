/** Frames a decision is based on. */
const FRAMES = 24;
/** Slowest and quickest a middling frame may be (ms) before the picture is drawn coarser or finer: 60 a second. */
const [SLOW, QUICK] = [21, 18];
const STEP = 0.84;
const COARSEST = 0.5;

/**
 * How sharply to draw a moving view (PERF-001): the share of full resolution, 1 to 0.5, that keeps it near 60 frames a
 * second. It drops a step when the middle one of the last FRAMES frames was slow, and tries a step finer only after a
 * good while, longer each time that fails, so it doesn't swing to and fro. Where even the coarsest picture is no quicker
 * (a browser held at 30 frames, or a slow processor) blurring it would be for nothing, so it goes back to full.
 */
export class Pace {
	scale = 1;
	/** Milliseconds of the middle frame, last time it was judged. */
	median = 0;
	private frames: number[] = [];
	private full = 0;
	private good = 0;
	private patience = 3000;
	private trying = false;
	private useless = false;

	/** Takes in a moving frame of `ms`. */
	frame(ms: number): void {
		this.frames.push(ms);
		if (this.frames.length < FRAMES) return;
		const median = (this.median = this.frames.sort((a, b) => a - b)[FRAMES / 2]);
		this.frames = [];
		if (this.useless) return;
		if (median > SLOW) {
			if (this.trying) this.patience *= 2;
			this.good = 0;
			this.trying = false;
			if (this.scale === 1) this.full = median;
			if (this.scale > COARSEST) this.scale = Math.max(COARSEST, this.scale * STEP);
			else if (median > 0.85 * this.full) [this.scale, this.useless] = [1, true];
		} else if (median < QUICK && this.scale < 1) {
			this.good += median * FRAMES;
			this.trying &&= this.good < this.patience;
			if (this.good < this.patience) return;
			this.scale = Math.min(1, this.scale / STEP);
			this.good = 0;
			this.trying = true;
		}
	}
}
