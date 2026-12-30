<script lang="ts">
	import { count, type History } from '#lib/data/history.ts';
	import { lands, type Band } from '#lib/data/lands.ts';
	import { REALMS } from '#lib/render/palette.ts';

	/** How the realms rose and fell, and how many people there were: drag along it to go to a year. */
	let {
		history,
		year,
		turn,
		tell
	}: {
		history: History;
		year: number;
		turn: (year: number) => void;
		tell: (realm: number) => void;
	} = $props();

	const [W, CROWD, H] = [320, 34, 150];
	const FATES = ['', 'conquered by', 'fallen apart', 'passed to the rulers of'];
	/** Realms that never held this share of the land stay grey. */
	const GREAT = 0.03;
	const { doc } = $derived(history);
	const { years, bands } = $derived(lands(history, 200));
	const top = $derived(Math.max(0.05, ...bands.at(-1)!.high));
	const great = $derived(bands.filter((b) => b.most >= GREAT));
	const greatest = $derived([...great].sort((a, b) => b.most - a.most).slice(0, 6));

	const x = (i: number) => (W * i) / (years.length - 1);
	const across = (y: number) => (W * (y - years[0])) / (doc.years - years[0]);
	const up = (share: number) => H - (H - CROWD - 6) * (share / top);
	const line = (points: number[]) => points.map((y, i) => `${x(i)} ${up(y).toFixed(1)}`);
	const area = (b: Band) => `M${line(b.low).join('L')}L${line(b.high).reverse().join('L')}Z`;

	const alive = $derived(history.alive());
	const most = $derived(Math.max(...alive));
	const crowd = $derived(
		alive
			.map((n, i) => [across(i * doc.frame), CROWD - (CROWD - 10) * (n / most)])
			.filter(([at]) => at >= 0)
			.map((p) => p.map((v) => v.toFixed(1)).join(' '))
			.join('L')
	);
	const ink = (realm: number) => `#${REALMS[history.hues[realm]].toString(16).padStart(6, '0')}`;

	/** Where a band is wide enough for the realm's name. */
	const names = $derived(
		great.flatMap((b) => {
			const { name } = doc.realms[b.realm];
			const half = Math.ceil(((name.length * 5.6) / 2 / W) * (years.length - 1));
			let [best, at, middle] = [11, -1, 0];
			for (let i = half; i < years.length - half; i++) {
				const span = [...Array(2 * half + 1).keys()].map((k) => i - half + k);
				const roof = Math.max(...span.map((k) => up(b.high[k])));
				const floor = Math.min(...span.map((k) => up(b.low[k])));
				if (floor - roof > best) [best, at, middle] = [floor - roof, i, (floor + roof) / 2];
			}
			return at < 0 ? [] : [{ name, x: x(at), y: middle }];
		})
	);

	let over = $state<number | null>(null);
	const shown = $derived(Math.max(over ?? year, years[0]));
	const now = $derived(years.findLastIndex((y) => y <= shown));
	const wide = (b: Band) => b.high[now] - b.low[now];
	const standing = $derived(bands.filter((b) => wide(b) > 0).sort((a, b) => wide(b) - wide(a)));
	const people = $derived.by(() => {
		const frame = Math.min(alive.length - 2, Math.floor(shown / doc.frame));
		return alive[frame] + (alive[frame + 1] - alive[frame]) * (shown / doc.frame - frame);
	});
	const share = (part: number) => (part < 0.01 ? 'under 1%' : `${Math.round(100 * part)}%`);
</script>

<figure>
	<div class="chart">
		<svg viewBox="0 0 {W} {H + 14}" aria-hidden="true">
			<path class="crowd" d="M0 {CROWD}L{crowd}L{W} {CROWD}Z" />
			<path class="count" d="M{crowd}" />
			<text x="0" y="8">People</text>
			<text x="0" y={CROWD + 14}>Land held (small realms in grey)</text>
			<path class="others" d="M0 {H}L{line(bands.at(-1)!.high).join('L')}L{W} {H}Z" />
			{#each great as band (band.realm)}
				<path class="band" d={area(band)} fill={ink(band.realm)} />
			{/each}
			{#each names as { name, x, y } (name + x)}
				<text class="name" {x} y={y + 3.5}>{name}</text>
			{/each}
			{#each [...Array(10).keys()].map((k) => 1000 * k) as tick (tick)}
				{#if across(tick) > 14}
					<path class="tick" d="M{across(tick)} {H}v3" />
					<text class="year" x={across(tick)} y={H + 13}>{tick.toLocaleString('en-US')}</text>
				{/if}
			{/each}
			<path class="axis" d="M0 {H}H{W}" />
			{#if (over ?? year) >= years[0]}
				<path class="now" d="M{across(shown)} 0V{H}" />
			{/if}
		</svg>
		<input
			type="range"
			min={years[0]}
			max={doc.years}
			step={doc.step}
			value={year}
			oninput={(e) => turn(e.currentTarget.valueAsNumber)}
			onpointermove={(e) => {
				if (e.pointerType !== 'mouse') return;
				const part = e.offsetX / e.currentTarget.clientWidth;
				over = years[0] + Math.max(0, Math.min(1, part)) * (doc.years - years[0]);
			}}
			onpointerleave={() => (over = null)}
			aria-label="Year, on the chart of realms"
		/>
	</div>
	<figcaption>
		<b>{(Math.round(shown / doc.step) * doc.step).toLocaleString('en-US')}</b>: {count(people)} people,
		{standing.length}
		{standing.length === 1 ? 'realm' : 'realms'}
		<ul>
			{#each standing.slice(0, 3) as band (band.realm)}
				<li>
					<i style:background={ink(band.realm)}></i><b>{share(wide(band))}</b>
					{doc.realms[band.realm].name}
				</li>
			{/each}
		</ul>
	</figcaption>
</figure>
<details>
	<summary>The greatest realms</summary>
	{#each greatest as { realm, most, peak } (realm)}
		{@const { name, founded, ended, fate, by } = doc.realms[realm]}
		<button type="button" onclick={() => tell(realm)}>
			<i style:background={ink(realm)}></i><b>{name}</b>, {founded.toLocaleString('en-US')} to {fate
				? ended.toLocaleString('en-US')
				: 'today'}: {share(most)} of the land in {years[peak].toLocaleString('en-US')}{fate
				? `, then ${FATES[fate]}${fate === 2 ? '' : ` ${doc.realms[by].name}`}`
				: ''}
		</button>
	{/each}
</details>

<style>
	figure {
		margin: 0 0 0.4rem;
	}
	.chart {
		position: relative;
	}
	svg {
		display: block;
		width: 100%;
	}
	input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: ew-resize;
		touch-action: pan-y;
	}
	.chart:has(input:focus-visible) {
		outline: 2px solid var(--accent);
	}
	text {
		font-size: 9.5px;
		fill: var(--ink);
	}
	.year {
		text-anchor: middle;
		font-variant-numeric: tabular-nums;
	}
	.name {
		text-anchor: middle;
		font-size: 10.5px;
		fill: #fff8e8;
	}
	.crowd {
		fill: rgb(59 47 36 / 0.1);
	}
	.count {
		fill: none;
		stroke: var(--ink);
		stroke-width: 1.5;
		stroke-linejoin: round;
	}
	.others {
		fill: rgb(138 117 88 / 0.4);
	}
	.band {
		stroke: var(--parchment);
		stroke-width: 0.75;
	}
	.axis,
	.tick {
		stroke: var(--ink-faded);
	}
	.now {
		stroke: var(--ink);
		stroke-width: 1;
	}
	figcaption {
		min-height: 3.9rem;
	}
	ul {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.9rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	i {
		display: inline-block;
		width: 0.65rem;
		height: 0.65rem;
		margin-right: 0.35rem;
	}
	summary {
		cursor: pointer;
	}
	button {
		display: block;
		width: 100%;
		padding: 0.3rem 0;
		font: inherit;
		text-align: left;
		color: inherit;
		background: none;
		border: 0;
		border-bottom: 1px solid rgb(59 47 36 / 0.15);
		cursor: pointer;
	}
</style>
