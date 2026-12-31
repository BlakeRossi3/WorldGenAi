import { count, dated, GOODS, seatOf, type History } from './history.ts';
import type { WarInfo } from './contract.ts';
import { lands } from './lands.ts';
import { NEAR } from './chronicle.ts';
import { BECAUSE, cause, number, outcome, reigning } from './names.ts';

/** A moment of a story, and where to look. */
export interface Chapter {
	title: string;
	text: string;
	year: number;
	cell: number;
	/** What there is to see up close, as loadSpot takes it. */
	spot?: string;
	/** Whether it is seen from so high that borders show. */
	wide?: boolean;
	/** The light it is told in; day if none. */
	mood?: 'dusk' | 'night' | 'winter';
}

/** One of the few great stories of a world (WEB-STORY, D-098): all of it happened there. */
export interface Story {
	title: string;
	hook: string;
	chapters: Chapter[];
	/** What people tell of it since: here, and nowhere else, there is magic. */
	tale: string;
}

/** What a story says in better words: a text for each chapter, and the tale. */
export interface Retelling {
	chapters: string[];
	tale: string;
}

/** A story as Claude retells it, if whoever runs the server gave it a key (D-118); null to tell it as it is. */
export async function retell({ title, hook, chapters, tale }: Story): Promise<Retelling | null> {
	const facts = {
		title,
		hook,
		chapters: chapters.map(({ title, text }) => ({ title, text })),
		tale
	};
	const headers = { 'content-type': 'application/json' };
	const asked = { method: 'POST', headers, body: JSON.stringify(facts) };
	const response = await fetch('/api/retell', asked).catch(() => null);
	const told = response?.status === 200 ? ((await response.json()) as Retelling) : null;
	return told?.chapters.length === chapters.length ? told : null;
}

type Found = Story & {
	kind: Kind;
	/** How great it is, against others of its kind. */
	weight: number;
	/** The realms it is about. */
	realms: number[];
};

/** What a middling world's best of each kind weighs. */
const USUAL = { fall: 0.36, feud: 14, vow: 6.2, knives: 5.6, betrayal: 53, city: 28, plague: 0.3 };
type Kind = keyof typeof USUAL;

const upper = (text: string) => text[0].toUpperCase() + text.slice(1);
const years = (n: number) => `${n > 999 ? count(n) : number(n)} year${n === 1 ? '' : 's'}`;

const NTH = 'first,second,third,fourth,fifth,sixth,seventh,eighth,ninth,tenth'.split(',');
const nth = (k: number) => NTH[k] ?? `${k + 1}th`;

/** The three greatest stories of a world, each of another kind and about other realms. `towns`: their names, by cell. */
export function stories(history: History, towns: Map<number, string>): Story[] {
	const { doc, mesh } = history;
	const { realms, wars } = doc;
	const name = (realm: number) => realms[realm].name;
	const ruler = (realm: number, year: number) =>
		realms[realm].rulers[reigning(doc, realm, year)].name;
	/** A ruler and their realm. */
	const who = (realm: number, year: number) => `${ruler(realm, year)} of ${name(realm)}`;
	const seat = (realm: number, year: number) => seatOf(realms[realm], year);
	const [east, south] = [0, 1].map((k) => (cell: number) => mesh.sites[2 * cell + k]);
	/** The town at a cell, or where that cell is. */
	const town = (cell: number) => {
		const far = (c: number) => Math.hypot(east(c) - east(cell), south(c) - south(cell));
		const near = [...towns.keys()].reduce((best, c) => (far(c) < far(best) ? c : best));
		if (near === cell) return towns.get(cell)!;
		return far(near) < NEAR ? `a town near ${towns.get(near)}` : `a town in ${where(cell)}`;
	};
	/** The town at a cell, or the one it lies near. */
	const by = (cell: number) => town(cell).replace('a town near ', '');
	const cells = Array.from({ length: mesh.sites.length / 2 }, (_, c) => c);
	const [wide, high] = [east, south].map((at) =>
		cells.reduce((most, c) => Math.max(most, at(c)), 1)
	);
	/** Which part of the land a cell lies in. */
	const where = (cell: number) => {
		const [x, y] = [east(cell) / wide, south(cell) / high];
		const part = `${y < 0.36 ? 'north' : y > 0.64 ? 'south' : ''}${x < 0.36 ? 'west' : x > 0.64 ? 'east' : ''}`;
		return part ? `the ${part.replace(/(north|south)(.)/, '$1-$2')}` : 'the middle of the land';
	};
	/** Who the ruler numbered `k` in its line was to the one before. */
	const kin = (realm: number, k: number) =>
		[
			'who is not of their family',
			'their child',
			'their sibling',
			'their cousin',
			'who was chosen to follow them'
		][realms[realm].rulers[k].kin];
	const later = (n: number) => (n ? `${upper(years(n))} later` : 'In the same year');
	/** One of `ways` to say it, the same each time. */
	const say = (salt: number, ...ways: string[]) => ways[salt % ways.length];
	const found: Found[] = [];

	const fight = (w: WarInfo): Pick<Chapter, 'year' | 'cell' | 'spot'> =>
		w.battle[2] > 1000
			? { year: w.battle[0], cell: w.battle[1], spot: `battles/${wars.indexOf(w)}` }
			: { year: w.from, cell: seat(w.defender, w.from) };
	/** A war in two or three sentences. */
	const tell = (w: WarInfo, first = `${who(w.attacker, w.from)} attacks ${name(w.defender)}`) =>
		`${first} ${cause(history, w)}. ${w.battle[2] > 1000 ? `In the worst battle, near ${by(w.battle[1])}, ${count(w.battle[2])} people die. ` : ''}${outcome(history, w)}`;
	const end = (realm: number): Chapter => {
		const { fate, ended, by, why, rulers, founded } = realms[realm];
		const last = rulers.at(-1)!.name;
		const at = { year: ended, cell: seat(realm, ended), mood: 'dusk' as const };
		const stood = `${name(realm)} had lasted ${years(ended - founded)}, under ${number(rulers.length)} rulers.`;
		if (fate === 1)
			return {
				...at,
				title: 'The last day',
				text: `The army of ${who(by, ended)} takes ${town(at.cell)}, the capital. ${last}, the last ruler of ${name(realm)}, loses the war and the realm with it. ${stood}`
			};
		if (fate === 2)
			return {
				...at,
				mood: 'winter',
				title: 'The end',
				text: `${name(realm)} is not conquered. It falls apart ${BECAUSE[why]}: town after town stops paying and obeying ${last}, its last ruler. ${stood}`
			};
		if (fate === 3)
			return {
				...at,
				title: 'The end of the family',
				text: `${last} leaves no heir who can hold the throne. By an old marriage it goes to ${who(by, ended)}, and ${name(realm)} becomes a part of ${name(by)}. ${stood}`
			};
		const now = history.at(doc.years);
		const held = now.realm.filter((r) => r === realm).length;
		return {
			...{ year: doc.years, cell: seat(realm, doc.years), wide: true },
			title: 'Today',
			text: `${name(realm)} still exists, but only ${Math.max(1, Math.round((100 * held) / now.realm.length))}% of the land is left to it. ${ruler(realm, doc.years)} rules it from ${town(seat(realm, doc.years))}.`
		};
	};

	// A great realm, from its beginning to its end.
	const { bands, years: at } = lands(history, 200);
	for (const { realm: id, most, peak, high, low } of bands) {
		const { rulers, founded, fate, parent, reason, seat: first, moves } = realms[id];
		if (most < 0.1 || rulers.length < 6) continue;
		if (!fate && high.at(-1)! - low.at(-1)! > 0.6 * most) continue;
		const top = at[peak];
		const gained = realms.filter((r) => r.by === id && r.fate !== 2 && r.ended <= top);
		const prize = gained.toSorted((a, b) => b.rulers.length - a.rulers.length)[0];
		const cracks: Chapter[] = [];
		const lost = moves.findIndex((m) => m.reason === 9 && m.year >= top);
		if (lost >= 0) {
			const { year, cell } = moves[lost];
			const old = moves[lost - 1]?.cell ?? first;
			const [, foe] = history.owners(old, year);
			cracks.push({
				...{ year, cell: old, mood: 'dusk' },
				title: 'The capital falls',
				text: `${foe >= 0 && foe !== id ? `The army of ${who(foe, year)} takes` : 'An enemy takes'} ${town(old)}, the capital of ${name(id)}. ${ruler(id, year)} escapes, and from now on rules what is left from ${town(cell)}.`
			});
		}
		const away = realms
			.filter((r) => r.parent === id && r.founded >= top)
			.sort((a, b) => b.rulers.length - a.rulers.length)[0];
		if (away)
			cracks.push({
				...{ year: away.founded, cell: away.seat, wide: true },
				title: 'The first part breaks away',
				text: `People near ${by(away.seat)} rise ${BECAUSE[away.reason]}. ${away.rulers[0].name} leads them. ${ruler(id, away.founded)} is not strong enough to stop them, and they found a realm of their own: ${away.name}.`
			});
		const slain = rulers.findIndex(
			(r, k) => r.death === 2 && r.by >= 0 && rulers[k + 1]?.from > top
		);
		if (slain >= 0) {
			const [r, next] = [rulers[slain], rulers[slain + 1]];
			cracks.push({
				...{ year: next.from, cell: seat(id, next.from), mood: 'night' },
				title: 'Murder in the palace',
				text: `${r.name}, who rules ${name(id)}, is murdered. ${r.by === id ? `${next.name}, ${kin(id, slain + 1)}, is behind it, and takes the throne.` : `The realm of ${name(r.by)} is behind it. ${next.name}, ${kin(id, slain + 1)}, takes over.`}`
			});
		}
		const share = Math.round(100 * most);
		found.push({
			kind: 'fall',
			weight: most,
			realms: [id],
			title: fate ? `The Rise and Fall of ${name(id)}` : `What Is Left of ${name(id)}`,
			hook: `${name(id)} began with ${town(first)} and the country around it, and came to rule ${share}% of all the land. ${fate ? 'Then it lost everything.' : 'Then it lost most of it again.'}`,
			chapters: [
				{
					...{ year: founded, cell: first },
					title: 'The beginning',
					text:
						parent < 0
							? `In ${where(first)} there are many clans, and no one rules them all. ${rulers[0].name} brings those around ${by(first)} under one rule, and founds the realm of ${name(id)}.`
							: `${upper(town(first))}${towns.has(first) ? `, in ${where(first)},` : ''} belongs to the realm of ${name(parent)}. Its people rise ${BECAUSE[reason]}. ${rulers[0].name} leads them, wins, and founds a realm of their own: ${name(id)}.`
				},
				...(prize
					? [
							{
								...{ year: prize.ended, cell: seatOf(prize, prize.ended) },
								title: 'It grows',
								text:
									prize.fate === 1
										? `${ruler(id, prize.ended)} conquers ${prize.name}, a neighbour that has lasted ${years(prize.ended - prize.founded)}. ${upper(town(seatOf(prize, prize.ended)))}, its capital, now belongs to ${name(id)}.`
										: `The ruling family of ${prize.name}, a neighbour, dies out. ${ruler(id, prize.ended)} inherits its throne through an old marriage, so ${name(id)} gains a whole realm without a war.`
							}
						]
					: []),
				{
					...{ year: top, cell: seat(id, top), wide: true },
					title: 'At its greatest',
					text: `Under ${ruler(id, top)}, ${name(id)} rules ${share}% of all the land from ${town(seat(id, top))}. ${gained.length > 1 ? `It has taken in ${number(gained.length)} other realms on the way. ` : ''}It will never be this large again.`
				},
				...cracks.sort((a, b) => a.year - b.year).slice(0, 3),
				end(id)
			],
			tale: say(
				id,
				`They say a giant sleeps under the great hall of ${by(first)}. He promised ${rulers[0].name} to lie still for as long as no ruler of ${name(id)} told a lie.`,
				`They say a woman came out of the river and lent ${rulers[0].name} the realm, and that one night she came back for what was hers.`,
				`They say ${rulers[0].name} is not dead but asleep, and will come back when the people of ${name(id)} need it most.`
			)
		});
	}

	// Two realms that fought again and again.
	const pairs = new Map<string, WarInfo[]>();
	for (const w of wars) {
		const key = [w.attacker, w.defender].sort((a, b) => a - b).join();
		pairs.set(key, [...(pairs.get(key) ?? []), w]);
	}
	for (const [key, all] of pairs) {
		const dead = all.reduce((sum, w) => sum + w.dead, 0);
		if (all.length < 4 || dead < 5000) continue;
		const [a, b] = key.split(',').map(Number);
		const [first, last] = [all[0], all.at(-1)!];
		const over = [a, b].find((r) => realms[r].fate === 1 && [a, b].includes(realms[r].by));
		const grudges = all.filter((w) => w.reason === 6 || w.broken).length;
		const great = all
			.slice(1)
			.toSorted(
				(x, y) =>
					(y.reason === 6 || y.broken ? 3 : 1) * y.dead -
					(x.reason === 6 || x.broken ? 3 : 1) * x.dead
			)
			.slice(0, 3)
			.sort((x, y) => x.from - y.from);
		found.push({
			kind: 'feud',
			weight:
				Math.min(10, all.length) +
				2 * Math.min(4, grudges) +
				2 * Math.log10(dead / 5000) +
				(over === undefined ? 0 : 2),
			realms: [a, b],
			title: `The ${upper(number(all.length))} Wars of ${name(a)} and ${name(b)}`,
			hook: `Two neighbours fought ${number(all.length)} wars in ${years(last.to - first.from)}. ${count(dead)} people died in them.`,
			chapters: [
				{
					...fight(first),
					title: 'The first war',
					text: `${name(a)} and ${name(b)} are neighbours in ${where(seat(first.defender, first.from))}. ${tell(first)}`
				},
				...great.map((w) => ({
					...fight(w),
					title: w.broken
						? 'A broken friendship'
						: w === last
							? 'The last war'
							: `The ${nth(all.indexOf(w))} war`,
					text: `${upper(years(w.from - all[all.indexOf(w) - 1].to))} after the ${nth(all.indexOf(w) - 1)} war ended${w.broken ? ' the two realms have become friends. Even so, ' : ', '}${tell(w)}`
				})),
				over === undefined
					? {
							...{ year: Math.min(doc.years, last.to + 40), cell: seat(last.defender, last.to) },
							wide: true,
							title: 'Afterwards',
							text:
								last.to > doc.years - 60
									? `The last of these wars ended ${last.to >= doc.years ? 'only now' : `${years(doc.years - last.to)} ago`}. Nothing says it will stay the last.`
									: `They never fight each other again. ${[a, b].map((r) => (realms[r].fate ? `${name(r)} comes to its end ${years(realms[r].ended - last.to)} after the last war` : `${name(r)} still exists today`)).join(', and ')}.`
						}
					: end(over)
			],
			tale: say(
				a + b,
				`They say two brothers once fought over a loaf of bread on that border, and that the loaf still lies there, turned to stone.`,
				`They say the crows on that border can speak, and know only two words: ${name(a)} and ${name(b)}.`,
				`They say the dead of both sides sit together under a hill there, drinking, and no longer remember what the wars were about.`
			)
		});
	}

	// An oath that passed from one ruler to the next.
	const OATHS: Record<number, string> = {
		2: 'to take revenge on %s',
		6: 'to free their realm from the tribute it pays to %s',
		7: 'to win back the place where their faith began, which belongs to %s',
		8: 'to unite their realm with %s, where people speak the same language'
	};
	realms.forEach(({ rulers }, id) =>
		rulers.forEach((r, k) => {
			if (r.sworn < 2 || !OATHS[r.aim] || !r.done) return;
			if (r.aim === 8 && realms[r.target].by !== id) return;
			const start = k - r.sworn;
			const line = rulers.slice(start, k + 1);
			const [oath, foe] = [OATHS[r.aim].replace('%s', name(r.target)), name(r.target)];
			const swore = line[0].from;
			const fought = wars.filter(
				(w) => [w.attacker, w.defender].includes(id) && [w.attacker, w.defender].includes(r.target)
			);
			const old = fought.findLast((w) => w.from <= swore && w.attacker === r.target);
			const slain = rulers.findLastIndex((q, i) => i < start && q.by === r.target);
			const won = fought.findLast((w) => w.from <= r.done && w.to >= r.done - 10);
			if (r.aim === 2 && (!won || (slain < 0 && !old))) return;
			const since = slain >= 0 ? swore - rulers[slain + 1].from : 0;
			const swears = `${since ? `${later(since)} ` : ''}${line[0].name}${slain === start - 1 && slain >= 0 ? `, ${kin(id, start)},` : ''} becomes ruler of ${name(id)} at the age of ${number(swore - line[0].born)}, and swears ${oath}.`;
			const place = doc.faiths[r.faith];
			const done = {
				2: `${r.name}, who swore it after ${rulers[k - 1].name}, wins the war against ${foe}. ${won ? outcome(history, won) : ''}`,
				6: `${r.name} stops paying, and ${foe} can no longer force ${name(id)} to.`,
				7: `${r.name} takes the country near ${place ? by(place.cell) : foe} from ${foe}. The place where the faith in ${place?.name} began is theirs.`,
				8: `${r.name} ${realms[r.target].fate === 3 ? 'inherits' : 'conquers'} ${foe}. The two realms are one now.`
			}[r.aim as 2 | 6 | 7 | 8];
			found.push({
				kind: 'vow',
				weight: r.sworn + (r.aim === 2 ? 2 : 1) + (slain >= 0 ? 1.5 : 0),
				realms: [id, r.target],
				title: say(
					k,
					`The Oath of ${line[0].name}`,
					`${upper(number(line.length))} Rulers, One Oath`
				),
				hook: `${line[0].name} of ${name(id)} swore ${oath}. It took ${number(line.length)} rulers and ${years(r.done - swore)}.`,
				chapters: [
					...(slain >= 0
						? [
								{
									year: rulers[slain + 1].from,
									cell: seat(id, rulers[slain + 1].from),
									mood: 'night' as const,
									title: 'How it began',
									text: `${rulers[slain].name} rules ${name(id)}, a realm in ${where(seat(id, swore))}, and ${rulers[slain].death === 1 ? `is killed in a battle against ${foe}, a neighbour` : `is murdered. The neighbouring realm of ${foe} is behind it`}.`
								}
							]
						: old && r.aim !== 7
							? [{ ...fight(old), title: 'How it began', text: tell(old) }]
							: []),
					{
						...{ year: swore, cell: seat(id, swore) },
						mood: 'dusk' as const,
						title: 'The oath',
						text: swears
					},
					...line.slice(1, Math.min(4, line.length - 1)).map((q, i) => {
						const before = line[i];
						const tried = fought.some((w) => w.from < q.from && w.to >= before.from);
						return {
							...{ year: q.from, cell: seat(id, q.from) },
							title: ['The second ruler', 'The third ruler', 'The fourth ruler'][i],
							text: `${before.name} has ruled for ${years(q.from - before.from)}${tried ? ` and has been at war with ${foe}` : ''}, and ${['dies', 'falls in battle', 'is murdered', 'is overthrown', 'is gone'][before.death]} without having kept the oath. ${q.name}, ${kin(id, start + i + 1)}, swears it again at the age of ${number(q.from - q.born)}.`
						};
					}),
					{
						...{ year: r.done, cell: seat(r.target, Math.min(r.done, realms[r.target].ended)) },
						title: 'The oath is kept',
						text: `${done} ${years(r.done - swore) === 'no years' ? '' : `It is ${years(r.done - swore)} since ${line[0].name} swore it.`}`
					}
				],
				tale: say(
					id + k,
					`They say the oath was carved on a bone of ${line[0].name}, and that the bone stayed warm until the day it was kept.`,
					`They say the ghost of ${line[0].name} walked the walls every night, until the oath was kept. Then no one saw it again.`,
					`They say a raven sat above the throne through all those years, and flew away on the evening the oath was kept.`
				)
			});
		})
	);

	// A throne taken by murder, again and again.
	realms.forEach(({ rulers }, id) => {
		const own = rulers.flatMap((r, k) =>
			r.death === 2 && r.by === id && rulers[k + 1] ? [k] : []
		);
		let best: number[] = [];
		own.forEach((_, i) => {
			const run = own.slice(i).filter((k) => rulers[k].from - rulers[own[i]].from <= 130);
			if (run.length > best.length) best = run;
		});
		if (best.length < 3) return;
		const shown = best.slice(-4);
		const last = best.at(-1)! + 1;
		const span = rulers[last].from - rulers[best[0] + 1].from;
		found.push({
			kind: 'knives',
			weight: best.length + Math.min(1, rulers.length / 40),
			realms: [id],
			title: `The Deadly Throne of ${name(id)}`,
			hook: `In ${years(span)}, ${number(best.length)} rulers of ${name(id)} were murdered by whoever took the throne after them.`,
			chapters: [
				...shown.map((k, i) => {
					const [dead, next] = [rulers[k], rulers[k + 1]];
					const ruled = years(next.from - dead.from);
					const murderer = k > 0 && best.includes(k - 1);
					const who = `${next.name}, ${kin(id, k + 1)},`;
					return {
						...{ year: next.from, cell: seat(id, next.from) },
						mood: 'night' as const,
						title: (best.length > 4
							? ['A murder', 'Another', 'And another', 'The last murder']
							: ['The first murder', 'The second', 'The third', 'The fourth'])[i],
						text: murderer
							? `${dead.name} became ruler by murder, and is not safe either. After ${ruled} ${who} has ${dead.name} murdered in turn, and takes the throne.`
							: `${i ? `Now ${dead.name} rules ${name(id)}.` : `${dead.name} rules ${name(id)}, a realm in ${where(seat(id, next.from))}.`} After ${ruled} ${who} has ${dead.name} murdered, and takes the throne.`
					};
				}),
				{
					...{
						year: rulers[last + 1]?.from ?? realms[id].ended,
						cell: seat(id, rulers[last].from)
					},
					title: 'The one who was left',
					text: `${rulers[last].name} rules for ${years((rulers[last + 1]?.from ?? realms[id].ended) - rulers[last].from)}, and ${['dies in bed. For once no one is murdered for the throne', 'falls in battle, not by the hand of a rival', `is murdered too, ${rulers[last].by >= 0 ? `though this time by order of ${name(rulers[last].by)}` : 'though no one finds out by whom'}`, `is overthrown ${BECAUSE[rulers[last + 1]?.rose]}`, 'is the last to rule the realm'][rulers[last].death]}.`
				}
			],
			tale: say(
				id,
				`They say the throne of ${name(id)} was cut from a gallows tree, and whispered at night to whoever slept near it.`,
				`They say the dead rulers still sit in the hall of ${by(seat(id, rulers[last].from))} after dark, and leave one chair free for the next.`
			)
		});
	});

	// Friends who became enemies.
	for (const w of wars) {
		if (!w.broken || w.dead < 1500) continue;
		const [a, d] = [w.attacker, w.defender];
		const wed = doc.weddings.findLast(
			(m) => [m.realm, m.to].includes(a) && [m.realm, m.to].includes(d) && m.year <= w.from
		);
		if (!wed || w.from - wed.year > 60) continue;
		const after = wars
			.filter(
				(v) =>
					v.attacker === d && v.defender === a && v.from > w.from && v.reason === 6 && v.wrong === 7
			)
			.slice(0, 2);
		const over = [a, d].find((r) => realms[r].fate === 1 && [a, d].includes(realms[r].by));
		if (!after.length && over === undefined) continue;
		const gap = w.from - wed.year;
		found.push({
			kind: 'betrayal',
			weight: Math.sqrt(w.dead) / 2 + 25 * after.length,
			realms: [a, d],
			title: say(w.from, `The Wedding and the War`, `How ${name(a)} Betrayed ${name(d)}`),
			hook: `${name(a)} and ${name(d)} were friends, and their ruling families had married. ${gap ? `Only ${years(gap)} later` : 'In the same year'} ${ruler(a, w.from)} of ${name(a)} attacked.`,
			chapters: [
				{
					...{ year: wed.year, cell: seat(wed.to, wed.year) },
					title: 'The wedding',
					text: `${name(a)} and ${name(d)} are neighbours in ${where(seat(d, wed.year))}, and friends. A child of ${realms[wed.realm].rulers[wed.ruler].name}, who rules ${name(wed.realm)}, marries into the ruling family of ${name(wed.to)}.`
				},
				{
					...{ ...fight(w), year: w.from },
					mood: 'dusk' as const,
					title: 'The betrayal',
					text: `${later(gap)} that friendship is broken: ${tell(w)}`
				},
				...after.map((v, k) => ({
					...fight(v),
					title: k ? 'Once more' : 'The answer',
					text: `${later(v.from - (k ? after[0].to : w.to))} ${tell(v)}`
				})),
				...(over === undefined ? [] : [end(over)])
			],
			tale: say(
				w.from,
				`They say the wine turned to blood in one cup at that wedding. The guest who held it warned everyone, and no one listened.`,
				`They say that since the betrayal no bread has risen in the hall where the wedding was.`,
				`They say the bride threw her ring into the sea when the war began, and that a fisherman finds it in his net on the eve of every new one.`
			)
		});
	}

	// A town everyone wanted.
	const burnt = new Map<number, number[]>();
	doc.disasters.forEach(
		(d, k) => d.blow === 5 && burnt.set(d.cell, [...(burnt.get(d.cell) ?? []), k])
	);
	for (const [cell, sacks] of burnt) {
		if (sacks.length < 2 || !towns.has(cell)) continue;
		const masters = history.masters(cell).filter(({ realm }) => realm >= 0);
		const dead = sacks.reduce((sum, k) => sum + doc.disasters[k].dead, 0);
		if (masters.length < 5) continue;
		const now = history.masters(cell).at(-1)!.realm;
		const market = doc.markets.find((m) => m.cell === cell);
		const shown = sacks.slice(-3);
		const times = sacks.length === 2 ? 'twice' : `${number(sacks.length)} times`;
		found.push({
			kind: 'city',
			weight: masters.length / 2 + 2 * sacks.length + Math.log10(dead),
			realms: [masters[0].realm, now],
			title: say(
				cell,
				`The Town That Burnt ${times.split(' ').map(upper).join(' ')}`,
				`${town(cell)}, the Town Everyone Wanted`
			),
			hook: `${town(cell)} has changed hands ${number(masters.length - 1)} times. It was stormed and burnt ${times}, and rebuilt every time.`,
			chapters: [
				{
					...{ year: masters[0].year, cell },
					title: 'The town',
					text: `${town(cell)} lies in ${where(cell)}. ${name(masters[0].realm)}, under ${ruler(masters[0].realm, masters[0].year)}, is the first realm to rule it.${market ? ` It will grow into a ${market.port ? 'port' : 'market town'} that lives off ${GOODS[market.good]}, and other realms want it for that.` : ''}`
				},
				...shown.map((k, i) => {
					const { year, dead } = doc.disasters[k];
					const [lost, won] = history.owners(cell, year);
					const army = won < 0 || won === lost ? 'An army' : `The army of ${who(won, year)}`;
					const before = i ? doc.disasters[shown[i - 1]].year : 0;
					return {
						...{ year, cell, spot: history.siege({ cell, year }) ? `camps/${k}` : undefined },
						mood: 'dusk' as const,
						title: ['It burns', 'It burns again', 'And again'][i],
						text: `${i ? `${later(year - before)} ${town(cell)} has been rebuilt. ` : ''}${army} storms the town${lost >= 0 && lost !== won ? `, which belongs to ${name(lost)}` : ''}, and burns it. ${count(dead)} people die.`
					};
				}),
				{
					...{ year: doc.years, cell },
					title: 'Today',
					text:
						now >= 0
							? `${town(cell)} belongs to ${name(now)}, and has since ${dated(history, history.masters(cell).at(-1)!.year)}. ${count(history.at(doc.years).people[cell])} people live in and around it.`
							: `No realm rules ${town(cell)} today.`
				}
			],
			tale: say(
				cell,
				`They say ${town(cell)} was never taken at all. Each time it sank into the ground with its people, and what the enemy burnt was only its shadow.`,
				`They say a blind child sits at the gate of ${town(cell)}, never growing older, and can name the next ruler who will come through it.`
			)
		});
	}

	// The greatest plague.
	const alive = history.alive();
	const living = (year: number) => alive[Math.floor(year / doc.frame)];
	const dying = doc.disasters
		.filter((d) => d.blow === 0)
		.map((d) => ({ ...d, share: d.dead / living(d.year) }))
		.sort((a, b) => b.share - a.share)[0];
	if (dying && dying.share > 0.08) {
		const { year, cell, dead, share } = dying;
		const back = doc.disasters.find(
			(d) => d.blow === 0 && d.year > year && d.year < year + 200 && d.dead > 0.01 * dead
		);
		const fell = realms
			.filter((r) => [1, 2].includes(r.fate) && r.ended > year && r.ended <= year + 50)
			.sort((a, b) => b.rulers.length - a.rulers.length);
		const holder = history.owners(cell, year)[0];
		const part =
			share > 0.4
				? 'almost half'
				: share > 0.28
					? 'about a third'
					: share > 0.22
						? 'about a quarter'
						: `about one in ${number(Math.round(1 / share))}`;
		const after = Math.min(doc.years, year + 200);
		const [before, then] = [living(year), living(after)];
		found.push({
			kind: 'plague',
			weight: share,
			realms: holder < 0 ? [] : [holder],
			title: say(year, 'The Great Plague', 'The Plague Years'),
			hook: `It killed ${part} of all people alive${back ? ', and came back' : ''}.`,
			chapters: [
				{
					...{ year, cell },
					title: 'The first deaths',
					text: `Before it comes, ${count(before)} people live in this world. The plague breaks out near ${by(cell)}${holder < 0 ? '' : `, in the realm of ${name(holder)}`}. Rats and their fleas carry it.`
				},
				{
					...{ year: Math.min(doc.years, year + 5), cell, wide: true },
					mood: 'winter',
					title: 'Down every road',
					text: `It travels with merchants, by road and by ship. ${count(dead)} people die, ${part} of all who were alive. In many places too few are left to bring in the harvest.`
				},
				...(back
					? [
							{
								...{ year: back.year, cell: back.cell },
								title: 'It comes back',
								text: `${later(back.year - year)} the plague returns, near ${by(back.cell)}. ${count(back.dead)} more people die, many of them born after the first time.`
							}
						]
					: []),
				...(fell.length
					? [
							{
								...{ year: fell[0].ended, cell: seatOf(fell[0], fell[0].ended), wide: true },
								title: 'Realms fall',
								text: `In the fifty years after the plague ${fell.length > 1 ? `${number(fell.length)} realms come` : 'one realm comes'} to an end. ${fell.length > 1 ? 'The oldest of them is' : 'It is'} ${fell[0].name}, which has lasted ${years(fell[0].ended - fell[0].founded)}: it ${fell[0].fate === 1 ? `is conquered by ${name(fell[0].by)}` : `falls apart ${BECAUSE[fell[0].why]}`}.`
							}
						]
					: []),
				{
					...{ year: after, cell, wide: true },
					title: after === year + 200 ? 'Two hundred years later' : 'Today',
					text: `${count(then)} people are alive, ${then > before ? 'more than before the plague' : then > 0.9 * before ? 'almost as many as before the plague' : 'still fewer than before the plague'}.`
				}
			],
			tale: say(
				year,
				`They say a woman in grey went from house to house ahead of it, and knocked. Whoever did not open the door lived.`,
				`They say one village danced for three days and nights, and that death passed it by, because it took them for ghosts.`
			)
		});
	}

	for (const { chapters } of found) {
		const last = chapters.at(-1)!.year;
		for (const c of chapters) c.year = Math.min(c.year, last);
		chapters.sort((a, b) => a.year - b.year);
	}
	const out: Found[] = [];
	for (const one of found.sort((a, b) => b.weight / USUAL[b.kind] - a.weight / USUAL[a.kind]))
		if (
			out.length < 3 &&
			!out.some((o) => o.kind === one.kind || o.realms.some((r) => one.realms.includes(r)))
		)
			out.push(one);
	return out.map(({ title, hook, chapters, tale }) => ({ title, hook, chapters, tale }));
}
