import type { RealmInfo, WarInfo } from './contract.ts';
import { count, dated, GOODS, GREATER, inTown, RENOWN, REVERES, seatOf } from './history.ts';
import { GROWN } from './house.ts';
import { lands } from './lands.ts';
import { AIMS, BECAUSE, byname, number } from './names.ts';
import { FATES, joins, nth, row, s, say, scene, upper, years } from './telling.ts';
import type { Chapter, Teller } from './telling.ts';

/** A story as it is told, with gaps where something did not happen. */
interface Told {
	title: string;
	hook: string;
	chapters: (Chapter | null | undefined)[];
	/** What people tell of it since: here, and nowhere else, there is magic. */
	tale: string;
}

/** What a story is about, before it is told. */
export interface Plot {
	/** How great it is, against others of its kind: a middling world's best of each comes to about 1. */
	weight: number;
	/** The realms it is about. */
	realms: number[];
	tell: () => Told;
}

const later = (n: number) => (n ? `${upper(years(n))} later` : 'In the same year');
const size = (r: RealmInfo) => r.rulers.length;
const longest = (realms: RealmInfo[]) => realms.toSorted((a, b) => size(b) - size(a))[0];

/** A great realm, from its beginning to its end. */
function falls(t: Teller): Plot[] {
	const { doc, realms, name, ruler, who, seat, town, by, lie, where, kin } = t;
	const { bands, years: at } = lands(t.history, 200);
	return bands.flatMap(({ realm: id, most, peak, high, low }) => {
		const { rulers, founded, fate, ended, parent, reason, seat: first, moves, renown } = realms[id];
		if (most < 0.1 || rulers.length < 6) return [];
		if (!fate && high.at(-1)! - low.at(-1)! > 0.6 * most) return [];
		const tell = (): Told => {
			const [top, key, one] = [at[peak], name(id), rulers[0].name];
			const share = Math.round(100 * most);
			const gained = realms.filter((r) => r.by === id && r.fate !== 2 && r.ended <= top);
			const prize = longest(gained);
			const taken = prize && town(seatOf(prize, prize.ended));
			const cracks: Chapter[] = [];
			const lost = moves.findIndex((m) => m.reason === 9 && m.year >= top);
			if (lost >= 0) {
				const { year, cell } = moves[lost];
				const old = moves[lost - 1]?.cell ?? first;
				const [, foe] = t.history.owners(old, year);
				cracks.push(
					scene(
						'The capital falls',
						year,
						old,
						`${foe >= 0 && foe !== id ? `The army of ${who(foe, year)} takes` : 'An enemy takes'} ${town(old)}, the capital of ${key}. ${ruler(id, year)} escapes, and from now on rules what is left from ${town(cell)}, ${lie(cell)}.`,
						{ mood: 'dusk' }
					)
				);
			}
			const away = longest(realms.filter((r) => r.parent === id && r.founded >= top));
			if (away)
				cracks.push(
					scene(
						say(key, ['A part breaks away', 'The first crack', 'One who won’t obey']),
						away.founded,
						away.seat,
						`People near ${by(away.seat)} rise ${BECAUSE[away.reason]}. ${away.rulers[0].name} leads them, ${away.rulers[0].name === ruler(id, away.founded) ? 'a ruler of the same name' : ruler(id, away.founded)} cannot stop them, and they have a realm of their own: ${away.name}. ${fate && away.ended > ended ? 'It will outlive the one it left.' : ''}`,
						{ wide: true }
					)
				);
			const slain = rulers.findIndex(
				(r, k) => r.death === 2 && r.by >= 0 && rulers[k + 1]?.from > top
			);
			if (slain >= 0) {
				const [r, next] = [rulers[slain], rulers[slain + 1]];
				cracks.push(
					scene(
						say(key, ['Murder in the palace', 'A death in the night']),
						next.from,
						seat(id, next.from),
						`${r.name}, who rules ${key}, is murdered. ${r.by === id ? `${next.name}, ${kin(id, slain + 1)}, is behind it, and takes the throne.` : `${name(r.by)} is behind it. ${next.name}, ${kin(id, slain + 1)}, takes over.`}`,
						{ mood: 'night' }
					)
				);
			}
			const laws = doc.decrees.some((d) => d.realm === id && d.what === 0 && d.year <= top);
			const now = t.at(top);
			const people = now.people.reduce((sum, n, c) => (now.realm[c] === id ? sum + n : sum), 0);
			return {
				title: fate
					? say(key, [
							`The Rise and Fall of ${key}`,
							`The Long Day of ${key}`,
							`When ${key} Was Great`
						])
					: `What Is Left of ${key}`,
				hook: say(`${key}hook`, [
					`${key} began with ${town(first)} and the country around it, and came to rule ${share}% of all the land. Then it lost ${fate ? 'everything' : 'most of it again'}.`,
					`Once ${key} ruled ${share}% of all the land. Today ${fate ? 'not one field is left of it' : 'little of that is left'}.`
				]),
				chapters: [
					scene(
						say(key, ['The beginning', 'A small country', one]),
						founded,
						first,
						`${t.omen(founded, parent)} ${
							parent < 0
								? say(`${key}first`, [
										`Round ${by(first)}, ${lie(first)} in ${where(first)}, every clan has its own chief. ${one}, ${t.aged(id, 0)}, brings them under one rule, and ${key} begins.`,
										`${key} begins as no more than ${by(first)} and the villages round it, ${lie(first)} in ${where(first)}. ${one}, ${t.aged(id, 0)}, is the first whom all the clans there obey.`
									])
								: say(`${key}first`, [
										`${upper(town(first))}, ${lie(first)}, belongs to ${name(parent)}. Its people rise ${BECAUSE[reason]}. ${one}, ${t.aged(id, 0)}, leads them, wins, and founds a realm of their own: ${key}.`,
										`${name(parent)} rules the country round ${by(first)}, ${lie(first)}, until its people rise ${BECAUSE[reason]}. They follow ${one}, ${t.aged(id, 0)}, and call what they have freed ${key}.`
									])
						}`
					),
					prize &&
						scene(
							say(key, ['It grows', 'The first great prize', 'A neighbour less']),
							prize.ended,
							seatOf(prize, prize.ended),
							prize.fate === 1
								? say(`${key}prize`, [
										`${ruler(id, prize.ended)} conquers ${prize.name}, a neighbour that has lasted ${years(prize.ended - prize.founded)}. ${upper(taken)}, its capital, now belongs to ${key}.`,
										`For ${years(prize.ended - prize.founded)} ${prize.name} has been a realm of its own. Now ${ruler(id, prize.ended)} takes ${taken}, its capital, and it is a part of ${key}.`
									])
								: prize.rulers.at(-1)!.death === 4
									? `${prize.name}, a neighbour, has long paid tribute to ${key}. Under ${ruler(id, prize.ended)} it becomes a part of it, and no one has to fight.`
									: `The ruling family of ${prize.name}, a neighbour, dies out. ${ruler(id, prize.ended)} inherits its throne through an old marriage, and ${key} gains a whole realm without a war.`
						),
					scene(
						say(key, ['At its greatest', 'The height of it', 'As far as it will go']),
						top,
						seat(id, top),
						`Under ${ruler(id, top)}, ${key} rules ${share}% of all the land from ${town(seat(id, top))}, and ${count(people)} people with it. ${gained.length > 1 ? `It has taken in ${number(gained.length)} other realms on the way.` : ''} ${laws ? 'Its laws are in writing, and it' : 'It'} is known for ${RENOWN[renown]}. It will never be this large again.`,
						{ wide: true }
					),
					...cracks.sort((a, b) => a.year - b.year).slice(0, 3),
					t.end(id),
					fate ? t.remains(id) : null
				],
				tale: say(`${key}tale`, [
					`They say a giant sleeps under the great hall of ${by(first)}. He promised ${one} to lie still for as long as no ruler of ${key} told a lie.`,
					`They say a woman came out of the water and lent ${one} the realm, and that one night she came back for what was hers.`,
					`They say ${one} is not dead but asleep, and will come back when the people of ${key} need it most.`,
					`They say ${one} was promised as much land as a horse could run round in a day, and that the horse was the wind.`,
					`They say a tree grew in ${by(first)} with a leaf for every village of ${key}, and that an old servant swept up the leaves each autumn and told no one how many.`
				])
			};
		};
		return { weight: most / 0.43, realms: [id], tell };
	});
}

/** Two realms that fought again and again. */
function feuds(t: Teller): Plot[] {
	const { doc, realms, wars, name, seat, where, by } = t;
	const pairs = new Map<string, WarInfo[]>();
	for (const w of wars) {
		const key = [w.attacker, w.defender].sort((a, b) => a - b).join();
		pairs.set(key, [...(pairs.get(key) ?? []), w]);
	}
	return [...pairs].flatMap(([pair, all]) => {
		const dead = all.reduce((sum, w) => sum + w.dead, 0);
		if (all.length < 4 || dead < 5000) return [];
		const [a, b] = pair.split(',').map(Number);
		const [first, last] = [all[0], all.at(-1)!];
		const over = [a, b].find((r) => realms[r].fate === 1 && [a, b].includes(realms[r].by));
		const bitter = (w: WarInfo) => w.reason === 6 || w.broken;
		const tell = (): Told => {
			const key = name(a) + name(b);
			const worth = (w: WarInfo) => (bitter(w) ? 3 : 1) * w.dead;
			const great = all
				.slice(1)
				.sort((x, y) => worth(y) - worth(x))
				.slice(0, 3)
				.sort((x, y) => x.from - y.from);
			const homes = [a, b].map((r) => seat(r, first.from));
			const near = t.far(homes[0], homes[1]) * t.map.kilometresPerUnit < 150 ? 'Only' : 'Some';
			const worst = all.toSorted((x, y) => (y.battle[2] ?? 0) - (x.battle[2] ?? 0))[0];
			const [, field, fallen] = worst.battle;
			const pause = (w: WarInfo, k: number) => {
				const i = all.indexOf(w);
				const between = i - all.indexOf(great[k - 1] ?? first) - 1;
				const peace = years(w.from - all[i - 1].to);
				if (w.broken)
					return `The two houses have made friends since. That ends ${peace} after the last war:`;
				if (between)
					return say(
						`${key}between`,
						[
							`${upper(number(between))} more war${between > 1 ? 's have' : ' has'} come and gone, and then ${peace} of peace.`,
							`There ${between > 1 ? `are ${number(between)} more wars` : 'is one more war'}, and after the last of them ${peace} without one.`,
							`${upper(peace)} have passed since the last time, and ${number(between)} other war${between > 1 ? 's' : ''} before that.`
						],
						k
					);
				return say(
					`${key}peace`,
					[
						`Peace lasts ${peace}.`,
						`For ${peace} the border is quiet.`,
						`The truce holds for ${peace}.`
					],
					k
				);
			};
			const still = [a, b].filter((r) => !realms[r].fate).length;
			const after =
				last.to > doc.years - 60
					? last.to < doc.years
						? `The last of these wars ended ${years(doc.years - last.to)} ago. Nothing says it will stay the last.`
						: `${name(a)} and ${name(b)} are at war as this is written.`
					: `They never fight each other again. ${
							still > 1
								? `Both realms still stand, and have had ${years(doc.years - last.to)} of peace with each other.`
								: [a, b]
										.filter((r) => realms[r].fate)
										.sort((r, q) => realms[r].ended - realms[q].ended)
										.map((r, k) => {
											const { ended, fate, by: heir } = realms[r];
											const gap = years(ended - last.to);
											const how =
												fate === 2 ? 'and not by any enemy' : `and its land goes to ${name(heir)}`;
											if (k) return `${name(r)} is gone too, ${gap} after the last war, ${how}.`;
											return ended - last.to > 100
												? `${name(r)} lasts for ${gap} more, until ${fate === 2 ? 'it falls apart' : `its land goes to ${name(heir)}`}.`
												: `${name(r)} comes to its end ${gap} after the last war, ${how}.`;
										})
										.join(' ')
						}`;
			return {
				title: say(key, [
					`The ${upper(number(all.length))} Wars of ${name(a)} and ${name(b)}`,
					`${name(a)} and ${name(b)}, Neighbours and Enemies`,
					`The Border of ${name(a)} and ${name(b)}`
				]),
				hook: say(`${key}hook`, [
					`Two neighbours fought ${number(all.length)} wars in ${years(last.to - first.from)}. ${count(dead)} people died in them.`,
					`${name(a)} and ${name(b)} went to war with each other ${number(all.length)} times. Between the first day and the last lie ${years(last.to - first.from)} and ${count(dead)} graves.`
				]),
				chapters: [
					{
						...t.fight(first),
						title: say(key, ['The first war', 'How it begins']),
						text: t.war(first, key, {
							first: `${name(a)} and ${name(b)} are neighbours in ${where(homes[0])}. ${near} ${t.apart(homes[0], homes[1])} km lie between ${by(homes[0])} and ${by(homes[1])}, their capitals.`
						})
					},
					...great.map((w, k) => ({
						...t.fight(w),
						title: w.broken
							? 'A broken friendship'
							: w === last && w.to < doc.years
								? 'The last war'
								: `The ${nth(all.indexOf(w))} war`,
						text: t.war(w, key, { turn: k + 1, first: pause(w, k) })
					})),
					over === undefined
						? scene(
								'Afterwards',
								Math.min(doc.years, last.to + 40),
								seat(last.defender, last.to),
								after,
								{ wide: true }
							)
						: t.end(over),
					fallen > 3000
						? scene(
								'The field today',
								doc.years,
								field,
								`The worst of all those days was in ${dated(t.history, worst.battle[0])}, near ${by(field)}: ${count(fallen)} dead. ${t.at(doc.years).people[field] > 100 ? 'People live and plough there now.' : 'Hardly anyone lives there now.'}`
							)
						: over === undefined
							? null
							: t.remains(over)
				],
				tale: say(`${key}tale`, [
					`They say two brothers once fought over a loaf of bread on that border, and that the loaf still lies there, turned to stone.`,
					`They say the crows on that border can speak, and know only two words: ${name(a)} and ${name(b)}.`,
					`They say the dead of both sides sit together under a hill there, drinking, and no longer remember what the wars were about.`,
					`They say the border stones walk at night, a step towards ${name(a)} and a step back towards ${name(b)}, and that this is how every one of the wars began.`,
					`They say a smith between ${by(homes[0])} and ${by(homes[1])} sold swords to both sides, and that no fire will burn where his forge stood.`
				])
			};
		};
		const weight =
			Math.min(10, all.length) +
			2 * Math.min(4, all.filter(bitter).length) +
			2 * Math.log10(dead / 5000) +
			(over === undefined ? 0 : 2);
		return { weight: weight / 15.5, realms: [a, b], tell };
	});
}

/** What rulers swear, by AIMS. */
const OATHS: Record<number, string> = {
	2: 'to take revenge on %s',
	6: 'to free their realm from the tribute it pays to %s',
	7: 'to win back the place where their faith began, which belongs to %s',
	8: 'to unite their realm with %s, where people speak the same language'
};

/** An oath that passed from one ruler to the next. */
function vows(t: Teller): Plot[] {
	const { doc, realms, wars, history, name, seat, where, by, kin, aged } = t;
	const found = realms.flatMap(({ rulers }, id) =>
		rulers.flatMap((r, k) =>
			r.sworn > 1 && OATHS[r.aim] && r.done && (r.aim !== 8 || realms[r.target].by === id)
				? { id, k, r, rulers }
				: []
		)
	);
	return found.flatMap(({ id, k, r, rulers }): Plot[] => {
		const start = k - r.sworn;
		const [line, foe, them] = [rulers.slice(start, k + 1), name(r.target), realms[r.target]];
		const swore = line[0].from;
		const fought = wars.filter((w) => joins({ realm: w.attacker, to: w.defender }, id, r.target));
		const old = fought.findLast(
			(w) => w.from <= swore && w.to > swore - 60 && w.attacker === r.target
		);
		const slain = rulers.findLastIndex(
			(q, i) => i < start && q.by === r.target && rulers[i + 1].from > swore - 60
		);
		const won = fought.find((w) => Math.abs(w.to - r.done) <= doc.step);
		if (r.aim === 2 && (!won || (slain < 0 && !old))) return [];
		const tell = (): Told => {
			const [oath, one] = [OATHS[r.aim].replace('%s', foe), line[0].name];
			const key = one + r.name + foe;
			const since = slain >= 0 ? swore - rulers[slain + 1].from : 0;
			const place = doc.faiths[r.faith];
			const home = seat(id, swore);
			const more = line.length - 2 - Math.min(3, line.length - 2);
			const first = `${more ? `${upper(number(more))} more ruler${more > 1 ? 's' : ''} swore it after that.` : ''} It is ${t.heir(id, k)} who keeps it.`;
			const last = r.done > swore ? `It is ${years(r.done - swore)} since ${one} swore it.` : '';
			const done = () => {
				if (r.aim === 2)
					return t.war(won!, key, {
						...{ turn: 1, first: first.trim(), last },
						one: won!.attacker === id ? r.name : undefined
					});
				const how =
					r.aim === 6
						? them.ended <= r.done
							? `${foe} itself has come to its end, and there is no one left to pay.`
							: `${r.name} stops paying, and ${foe} is no longer strong enough to make ${name(id)} pay.`
						: r.aim === 7
							? `${r.name} takes the country near ${by(place.cell)}${history.owners(place.cell, r.done)[0] === r.target ? ` from ${foe}` : ''}. The place where the faith in ${place.name} began is theirs.`
							: them.fate === 3
								? `${foe} falls to ${r.name} without a fight, by ${them.rulers.at(-1)!.death === 4 ? 'treaty' : 'inheritance'}. The two realms are one now.`
								: `${r.name} takes ${by(seat(r.target, them.ended))}, the last town of ${foe} that held out. The two realms are one now.`;
				return `${first} ${how} ${last}`;
			};
			const heirs = line.slice(1, Math.min(4, line.length - 1)).map((q, i) => {
				const last = line[i];
				const tried = fought.filter((w) => w.from < q.from && w.from >= last.from).length;
				const times = tried > 1 ? (tried > 2 ? ` ${number(tried)} times` : ' twice') : '';
				const how = `${FATES[last.death]} after ${years(q.from - last.from)}`;
				const tale = say(
					key,
					tried
						? [
								`${last.name} goes to war with ${foe}${times} for it, and ${how} with the oath unkept.`,
								`${last.name} tries to keep it by war${times}, fails, and ${how}.`,
								`${last.name} marches against ${foe}${times}, does not win what was sworn, and ${how}.`
							]
						: [
								`${last.name} ${how} without having kept it.`,
								`Nothing comes of it under ${last.name}, who ${how}.`,
								`${last.name} ${how}, and the oath is no nearer to being kept.`
							],
					i
				);
				const next = `${q.name}, ${kin(id, start + i + 1)}, ${aged(id, start + i + 1)}`;
				return scene(
					`The ${nth(i + 1)} ruler`,
					q.from,
					seat(id, q.from),
					`${tale} ${say(key, [`${next}, swears it again.`, `It is left to ${next}.`, `${next}, takes it up.`], i)}`
				);
			});
			return {
				title: say(key, [
					`The Oath of ${one}`,
					`${upper(number(line.length))} Rulers, One Oath`,
					`What ${one} Swore`
				]),
				hook: say(`${key}hook`, [
					`${one} of ${name(id)} swore ${oath}. It took ${number(line.length)} rulers and ${years(r.done - swore)}.`,
					`${one} of ${name(id)} swore ${oath}. It was ${r.name} who kept the oath, ${years(r.done - swore)} later.`
				]),
				chapters: [
					slain >= 0
						? scene(
								'How it began',
								rulers[slain + 1].from,
								seat(id, rulers[slain + 1].from),
								`${rulers[slain].name} rules ${name(id)}, a realm in ${where(home)}, and ${rulers[slain].death === 1 ? `is killed in a battle against ${foe}, a neighbour` : `is murdered. ${foe}, a neighbour, is behind it`}.`,
								{ mood: 'night' }
							)
						: old && r.aim !== 7
							? { ...t.fight(old), title: 'How it began', text: t.war(old, key) }
							: null,
					scene(
						'The oath',
						swore,
						home,
						`${t.omen(swore, id)} ${since ? later(since) : ''} ${one}, ${slain === start - 1 && slain >= 0 ? `${kin(id, start)}, ` : ''}${aged(id, start)}, becomes ruler of ${name(id)}, and in ${by(home)}, ${t.lie(home)}, ${swore - line[0].born < GROWN ? 'is made to swear' : 'swears'} ${oath}.`,
						{ mood: 'dusk' }
					),
					...heirs,
					scene('The oath is kept', r.done, seat(r.target, Math.min(r.done, them.ended)), done()),
					realms[id].fate ? t.remains(id) : t.today(id)
				],
				tale: say(`${key}tale`, [
					`They say the oath was carved on a bone of ${one}, and that the bone stayed warm until the day it was kept.`,
					`They say ${one} walked the walls of ${by(home)} every night after death, until the oath was kept. Then no one heard the steps again.`,
					`They say a raven sat above the throne through all those years, and flew away on the evening the oath was kept.`,
					`They say each ruler was given the oath to eat, baked into bread, and that none of them was ever full again until it was done.`,
					`They say a candle was lit in ${by(home)} when ${one} swore it. It burnt through ${number(line.length)} reigns, and ${r.name} blew it out.`
				])
			};
		};
		const weight = r.sworn + (r.aim === 2 ? 2 : 1) + (slain >= 0 ? 1.5 : 0);
		return [{ weight: weight / 5.5, realms: [id, r.target], tell }];
	});
}

/** A throne taken by murder, again and again. */
function knives(t: Teller): Plot[] {
	const { realms, name, seat, by, lie, kin } = t;
	return realms.flatMap(({ rulers, fate }, id) => {
		const own = rulers.flatMap((r, k) =>
			r.death === 2 && r.by === id && rulers[k + 1] ? [k] : []
		);
		let best: number[] = [];
		own.forEach((_, i) => {
			const run = own.slice(i).filter((k) => rulers[k].from - rulers[own[i]].from <= 130);
			if (run.length > best.length) best = run;
		});
		if (best.length < 3) return [];
		const tell = (): Told => {
			const key = name(id);
			const shown = best.slice(-4);
			const last = best.at(-1)! + 1;
			const [survivor, until] = [rulers[last], t.until(id, last)];
			const span = survivor.from - rulers[best[0] + 1].from;
			const home = by(seat(id, rulers[shown[0]].from));
			const titles =
				best.length > 4
					? ['A murder', 'Another', 'And another', 'The last murder']
					: ['The first murder', 'The second', 'The third', 'The fourth'];
			const murder = (k: number, i: number) => {
				const [{ name: dead, from }, next] = [rulers[k], rulers[k + 1]];
				const ruled = years(next.from - from);
				const heir = `${next.name}, ${kin(id, k + 1)}`;
				const quiet = i ? k - shown[i - 1] - 1 : -1;
				if (!quiet)
					return say(
						`${key}again`,
						[
							`${dead} became ruler by murder, and is not safe either. After ${ruled} ${heir}, does the same to ${dead}.`,
							`${dead} keeps what was won by murder for ${ruled}. Then it is lost the same way, to ${heir}.`,
							`Of all people ${dead} should have seen it coming. After ${ruled} ${heir}, has the murderer murdered, and rules.`
						],
						i
					);
				const since = quiet > 1 ? `${number(quiet - 1)} ruler${quiet > 2 ? 's' : ''}` : '';
				const open = !i
					? `${dead} rules ${key} from ${by(seat(id, from))}, ${lie(seat(id, from))}.`
					: say(
							`${key}open`,
							since
								? [
										`${upper(since)} came and went in between, and now ${dead} holds the throne.`,
										`${dead} comes to rule after ${since} whom no rival killed.`,
										`Then the throne is safe for ${since}, but not for ${dead}.`
									]
								: [
										`${dead} is next on the throne.`,
										`${dead} comes to rule after that.`,
										`Now it is the turn of ${dead}.`
									],
							i
						);
				return `${open} ${say(
					`${key}kill`,
					[
						`After ${ruled} ${heir}, has ${dead} murdered, and takes the throne.`,
						`${upper(ruled)} into that reign there is a murder in the palace. ${heir}, is behind it, and rules from that day.`,
						`${heir}, does not wait for ${dead} to die. The murder is done after ${ruled}, and the throne is free.`,
						`${dead} is given ${ruled}. Then ${heir}, sends the murderers, and gives the orders from now on.`
					],
					i
				)}`;
			};
			const left = [
				'dies in bed. For once no one is murdered for the throne',
				'falls in battle, not by the hand of a rival',
				`is murdered too, ${survivor.by >= 0 ? `though this time by order of ${name(survivor.by)}` : 'though no one finds out by whom'}`,
				`is overthrown ${BECAUSE[rulers[last + 1]?.rose]}`,
				'is the last to rule the realm'
			][survivor.death];
			return {
				title: say(key, [
					`The Deadly Throne of ${key}`,
					`${upper(number(best.length))} Murders in ${key}`,
					`Who Sits on the Throne of ${key}`
				]),
				hook: say(`${key}hook`, [
					`In ${years(span)}, ${number(best.length)} rulers of ${key} were murdered by whoever took the throne after them.`,
					`${upper(number(best.length))} times in ${years(span)} a ruler of ${key} was murdered, and each time the murderer ruled next.`
				]),
				chapters: [
					...shown.map((k, i) => {
						const year = rulers[k + 1].from;
						return scene(titles[i], year, seat(id, year), murder(k, i), { mood: 'night' });
					}),
					scene(
						say(key, ['The one who was left', 'The end of it']),
						until,
						seat(id, survivor.from),
						`${survivor.name} rules for ${years(until - survivor.from)}, and ${left}. ${byname(t.doc, id, last) === 'the Usurper' ? `The chronicles know the last of the murderers as ${survivor.name} the Usurper.` : ''}`
					),
					fate ? t.remains(id) : t.today(id)
				],
				tale: say(`${key}tale`, [
					`They say the throne of ${key} was cut from a gallows tree, and whispered at night to whoever slept near it.`,
					`They say the dead rulers still sit in the hall of ${home} after dark, and leave one chair free for the next.`,
					`They say one cook in ${home} served them all, and that the soup was always salted with the tears of the one before.`,
					`They say there was a door in the palace of ${home} that only murderers could see, and that it led back into the same room.`,
					`They say whoever sat on the throne of ${key} cast two shadows, and had to watch the second one.`
				])
			};
		};
		return { weight: (best.length + Math.min(1, size(realms[id]) / 40)) / 5, realms: [id], tell };
	});
}

/** Friends who became enemies. */
function betrayals(t: Teller): Plot[] {
	const { doc, realms, wars, name, ruler, seat, where, by } = t;
	return wars.flatMap((w): Plot[] => {
		if (!w.broken || w.dead < 1500) return [];
		const [a, d] = [w.attacker, w.defender];
		const wed = doc.weddings.findLast((m) => joins(m, a, d) && m.year <= w.from);
		if (!wed || w.from - wed.year > 60) return [];
		const after = wars
			.filter((v) => v.attacker === d && v.defender === a && v.from > w.from)
			.filter((v) => v.reason === 6 && v.wrong === 7)
			.slice(0, 2);
		const over = [a, d].find((r) => realms[r].fate === 1 && [a, d].includes(realms[r].by));
		if (!after.length && over === undefined) return [];
		const tell = (): Told => {
			const [gap, key] = [w.from - wed.year, name(a) + name(d) + w.from];
			const { rulers } = realms[wed.realm];
			const parent = rulers[wed.ruler];
			const born = parent.born + parent.children[2 * wed.child];
			const alive = born + parent.children[2 * wed.child + 1] > w.from;
			const now = realms[a].rulers.findLast((r) => r.from <= w.from)!;
			const [hall, age] = [seat(wed.to, wed.year), number(wed.year - born)];
			const home = by(hall);
			const bells =
				t.history.craftAt(hall, wed.year) < 3.5 ? `drums of ${home} beat` : `bells of ${home} rang`;
			// Who attacks the realm the child married into, if it is their own house that does.
			const own =
				wed.realm !== a || !alive
					? ''
					: now === parent
						? `${now.name} makes war on the house where a child of their own lives.`
						: now.parent === wed.ruler
							? `${now.name} makes war on the house where a brother or sister lives.`
							: '';
			return {
				title: say(key, [
					`The Wedding and the War`,
					`How ${name(a)} Betrayed ${name(d)}`,
					`The Broken Friendship of ${name(a)} and ${name(d)}`
				]),
				hook: say(`${key}hook`, [
					`${name(a)} and ${name(d)} were friends, and their ruling families had married. ${gap && gap < 15 ? `Only ${years(gap)} later` : later(gap)} ${ruler(a, w.from)} of ${name(a)} attacked.`,
					`Between the wedding and the war lay ${gap ? years(gap) : 'not even a year'}. Then ${ruler(a, w.from)} of ${name(a)} attacked ${name(d)} all the same, and ${count(w.dead)} people died.`
				]),
				chapters: [
					scene(
						'The wedding',
						wed.year,
						seat(wed.to, wed.year),
						`${name(a)} and ${name(d)} are neighbours in ${where(seat(d, wed.year))}, and friends. ${say(
							key,
							[
								`In ${home} there is a wedding: a child of ${parent.name}, who rules ${name(wed.realm)}, marries into the house that rules ${name(wed.to)}, at the age of ${age}.`,
								`To keep it so, ${parent.name} of ${name(wed.realm)} gives a child, ${age} years old, in marriage to the house that rules ${name(wed.to)}.`
							]
						)}`
					),
					{
						...{ ...t.fight(w), year: w.from },
						mood: 'dusk',
						title: say(key, ['The betrayal', 'The friendship ends']),
						text: t.war(w, key, { first: `${later(gap)} that friendship is broken. ${own}`.trim() })
					},
					...after.map((v, k) => ({
						...t.fight(v),
						title: k ? 'Once more' : 'The answer',
						text: t.war(v, key, {
							turn: k + 1,
							first: `${later(v.from - (k ? after[0].to : w.to))} ${k ? 'it is still not forgotten.' : `${name(d)} wants to see it paid for.`}`
						})
					})),
					...(over === undefined
						? [t.today(realms[a].fate ? d : a)].filter(() => !realms[a].fate || !realms[d].fate)
						: [t.end(over), t.remains(over)])
				],
				tale: say(`${key}tale`, [
					`They say the wine turned to blood in one cup at that wedding. The guest who held it warned everyone, and no one listened.`,
					`They say that since the betrayal no bread has risen in the hall where the wedding was.`,
					`They say the bride threw her ring into the water when the war began, and that a fisherman finds it in his net on the eve of every new one.`,
					`They say the ${bells} by themselves on the night before the war, as they had for the wedding.`,
					`They say the two families shared a dog that day, and that it ran from one house to the other until the war was over, and then lay down on the border.`
				])
			};
		};
		return [{ weight: (Math.sqrt(w.dead) / 2 + 25 * after.length) / 59, realms: [a, d], tell }];
	});
}

/** A town everyone wanted. */
function cities(t: Teller): Plot[] {
	const { doc, history, towns, name, who, lie, where } = t;
	const burnt = new Map<number, number[]>();
	doc.disasters.forEach(
		(d, k) => d.blow === 5 && burnt.set(d.cell, [...(burnt.get(d.cell) ?? []), k])
	);
	return [...burnt].flatMap(([cell, sacks]): Plot[] => {
		if (sacks.length < 2 || !towns.has(cell)) return [];
		const masters = history.masters(cell);
		const lords = masters.filter(({ realm }) => realm >= 0);
		if (lords.length < 5) return [];
		const dead = sacks.reduce((sum, k) => sum + doc.disasters[k].dead, 0);
		const now = masters.at(-1)!;
		const tell = (): Told => {
			const key = towns.get(cell)!;
			const market = doc.markets.find((m) => m.cell === cell);
			const shown = sacks.slice(-3);
			const times = sacks.length === 2 ? 'twice' : `${number(sacks.length)} times`;
			const wall = history.walls.get(cell) ?? Infinity;
			const people = count(t.at(doc.years).people[cell]);
			const storm = (k: number, i: number) => {
				const { year, dead } = doc.disasters[k];
				const [lost, won] = history.owners(cell, year);
				const siege = history.siege({ cell, year });
				const army = won < 0 || won === lost ? 'an army' : `the army of ${who(won, year)}`;
				const [from, loses] =
					lost < 0 || lost === won
						? ['', '']
						: [` from ${name(lost)}`, `, and ${name(lost)} has lost the town`];
				const before = i
					? `${later(year - doc.disasters[shown[i - 1]].year)} ${i > 1 ? 'there is a town here again, and something to take' : 'the houses stand again'}.`
					: '';
				const war =
					siege && year > siege.from
						? say(
								`${key}siege`,
								[
									`The war between ${name(siege.won)} and ${name(siege.lost)} has gone on for ${years(year - siege.from)} when it comes to ${key}.`,
									`In the ${nth(year - siege.from - 1)} year of its war with ${name(siege.lost)}, ${name(siege.won)} reaches ${key}.`,
									`${name(siege.won)} and ${name(siege.lost)} have been at war for ${years(year - siege.from)}, and now it is the turn of ${key}.`
								],
								i
							)
						: '';
				const fire = say(
					key,
					[
						`${upper(army)} takes the town${from}, and burns it. ${count(dead)} people die.`,
						`${upper(army)} comes ${wall < year ? 'over the walls' : 'into a town that has no walls'}, and ${key} burns. ${count(dead)} are dead${loses}.`,
						`${count(dead)} people die when ${army} storms the town. What can be carried off is carried off, and the rest burns.`
					],
					i
				);
				return scene(
					['It burns', 'It burns again', 'And again'][i],
					year,
					cell,
					`${before} ${war} ${fire}`,
					{
						spot: siege ? `camps/${k}` : undefined,
						mood: 'dusk'
					}
				);
			};
			return {
				title: say(key, [
					`The Town That Burnt ${times.split(' ').map(upper).join(' ')}`,
					`${key}, the Town Everyone Wanted`,
					`The Gates of ${key}`
				]),
				hook: say(`${key}hook`, [
					`${key} has changed hands ${number(lords.length - 1)} times. It was stormed and burnt ${times}, and rebuilt every time.`,
					`${upper(times)} an army burnt ${key} down. ${count(dead)} people died in it, and each time others came and built it again.`
				]),
				chapters: [
					scene(
						say(key, ['The town', 'A place worth having']),
						lords[0].year,
						cell,
						`${key} lies ${lie(cell)}, in ${where(cell)}. ${who(lords[0].realm, lords[0].year)} is the first who rules it. ${market ? `It will grow into a ${market.port ? 'port' : 'market town'} that lives off ${GOODS[market.good]}, and others will want it for that.` : `In time ${number(new Set(lords.map(({ realm }) => realm)).size)} realms will have owned it.`}`
					),
					...shown.map(storm),
					scene(
						'Today',
						doc.years,
						cell,
						now.realm >= 0
							? `${key} has belonged to ${name(now.realm)} since ${dated(history, now.year)}. ${people} people live in and around it${wall < doc.years ? `. It has had walls since ${dated(history, wall)}` : ''}.`
							: `No realm rules ${key} today. ${people} people live in and around it.`
					)
				],
				tale: say(`${key}tale`, [
					`They say ${key} was never taken at all. Each time it sank into the ground with its people, and what the enemy burnt was only its shadow.`,
					`They say a blind child sits at the gate of ${key}, never growing older, and can name the next ruler who will come through it.`,
					`They say storks carried the fire out of ${key} in their beaks, house by house, and that no one there has harmed a stork since.`,
					`They say the first stone of ${key} was laid on a debt that was never paid, and that someone comes to ask for it every few hundred years.`,
					`They say there is one house in ${key} that has never burnt, and that no two people agree on which.`
				])
			};
		};
		const weight = lords.length / 2 + 2 * sacks.length + Math.log10(dead);
		return [{ weight: weight / 30, realms: [lords[0].realm, now.realm], tell }];
	});
}

/** The greatest plague. */
function plagues(t: Teller): Plot[] {
	const { doc, realms, history, name, by, lie } = t;
	const alive = history.alive();
	const living = (year: number) => alive[Math.floor(year / doc.frame)];
	const dying = doc.disasters
		.filter((d) => d.blow === 0)
		.map((d) => ({ ...d, share: d.dead / living(d.year) }))
		.sort((a, b) => b.share - a.share)[0];
	if (!dying || dying.share <= 0.08) return [];
	const { year, cell, dead, share } = dying;
	const holder = history.owners(cell, year)[0];
	const tell = (): Told => {
		const key = by(cell) + year;
		const back = doc.disasters.filter(
			(d) => d.blow === 0 && d.year > year && d.year < year + 200 && d.dead > 0.01 * dead
		);
		const again = back.toSorted((a, b) => b.dead - a.dead)[0];
		const fell = realms.filter(
			(r) => [1, 2].includes(r.fate) && r.ended > year && r.ended <= year + 50
		);
		const old = longest(fell);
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
		const market = doc.markets.find((m) => m.cell === cell && m.from <= year && m.to >= year);
		return {
			title: say(key, [
				'The Great Plague',
				'The Plague Years',
				`The Sickness That Came to ${by(cell)}`
			]),
			hook: say(`${key}hook`, [
				`It killed ${part} of all people alive${again ? ', and came back' : ''}.`,
				`In a few years ${count(dead)} people died, ${part} of all there were.`
			]),
			chapters: [
				scene(
					'The first deaths',
					year,
					cell,
					`${count(before)} people live in this world when the plague breaks out near ${by(cell)}, ${lie(cell)}${holder < 0 ? '' : `, in the realm of ${name(holder)}`}. ${market ? `Merchants come there for ${GOODS[market.good]}, and rats travel with their goods.` : 'Rats and their fleas carry it from house to house.'}`
				),
				scene(
					'Down every road',
					Math.min(doc.years, year + 5),
					cell,
					say(key, [
						`It travels with merchants, by road and by ship. ${count(dead)} people die, ${part} of all who were alive. In many places too few are left to bring in the harvest.`,
						`Those who can, flee, and take it with them. In the end ${count(dead)} people are dead of it, ${part} of all who were alive.`,
						`No border stops it, and no wall. ${count(dead)} people die of it, ${part} of all there are. The ripe corn stands in the fields, and there are too few to cut it.`
					]),
					{ wide: true, mood: 'winter' }
				),
				again &&
					scene(
						'It comes back',
						again.year,
						again.cell,
						`${later(again.year - year)} the plague is back, near ${by(again.cell)}. ${count(again.dead)} more people die${again.year - year > 20 ? ', many of them born after the first time' : ''}. ${back.length > 1 ? `In two hundred years it returns ${back.length > 2 ? `${number(back.length)} times` : 'twice'}.` : ''}`
					),
				old &&
					scene(
						'Realms fall',
						old.ended,
						seatOf(old, old.ended),
						`In the fifty years after the plague ${fell.length > 1 ? `${number(fell.length)} realms come` : 'one realm comes'} to an end. ${fell.length > 1 ? 'The one with the longest line of rulers is' : 'It is'} ${old.name}, which has lasted ${years(old.ended - old.founded)}: it ${old.fate === 1 ? `is conquered by ${name(old.by)}` : `falls apart ${BECAUSE[old.why]}`}.`,
						{ wide: true }
					),
				scene(
					after === year + 200 ? 'Two hundred years later' : 'Today',
					after,
					cell,
					`${count(then)} people are alive, ${then > before ? 'more than before the plague' : then > 0.9 * before ? 'almost as many as before the plague' : 'still fewer than before the plague'}.`,
					{ wide: true }
				)
			],
			tale: say(`${key}tale`, [
				`They say a woman in grey went from house to house ahead of it, and knocked. Whoever did not open the door lived.`,
				`They say one village danced for three days and nights, and that death passed it by, because it took them for ghosts.`,
				`They say it came to ${by(cell)} as a beggar, and that only the one who gave it bread was told its name.`,
				`They say the last to die of it was Death’s own servant, who had forgotten the way home.`
			])
		};
	};
	return [{ weight: share / 0.39, realms: holder < 0 ? [] : [holder], tell }];
}

/** A throne that went to another house by an old marriage. */
function heirs(t: Teller): Plot[] {
	const { doc, realms, wars, name, ruler, who, seat, town, by, lie } = t;
	return realms.flatMap((r, id): Plot[] => {
		const last = r.rulers.at(-1)!;
		if (r.fate !== 3 || last.death === 4 || size(r) < 8) return [];
		const wed = doc.weddings.findLast((m) => joins(m, id, r.by) && m.year <= r.ended);
		if (!wed) return [];
		const to = realms[r.by];
		const rival = wars.find(
			(w) => w.defender === r.by && w.reason === 11 && w.from >= r.ended && w.from <= r.ended + 60
		);
		const away = longest(
			realms.filter(
				(q) =>
					q.parent === r.by &&
					q.founded > r.ended &&
					q.founded < r.ended + 300 &&
					t.history.owners(q.seat, r.ended)[0] === id
			)
		);
		const tell = (): Told => {
			const key = r.name + to.name;
			const parent = realms[wed.realm].rulers[wed.ruler];
			const age = wed.year - parent.born - parent.children[2 * wed.child];
			const kids = last.children.length / 2;
			const [k, home] = [size(r) - 1, seat(id, r.ended)];
			const bond = to.ended - r.ended;
			return {
				title: say(key, [
					`The Wedding That Won a Throne`,
					`The Last of ${s(r.name)} House`,
					`How ${to.name} Inherited ${r.name}`
				]),
				hook: say(`${key}hook`, [
					`${r.name} had stood for ${years(r.ended - r.founded)}. No army took it: it was lost for want of an heir.`,
					`When ${last.name} of ${r.name} was dead, no heir was left. A wedding decided who would rule.`
				]),
				chapters: [
					scene(
						'The wedding',
						wed.year,
						seat(wed.to, wed.year),
						say(key, [
							`${r.name} and ${to.name} are neighbours, and marry to stay friends. A child of ${parent.name}, who rules ${name(wed.realm)}, goes to ${by(seat(wed.to, wed.year))} at the age of ${number(age)}, and marries into the house that rules ${name(wed.to)}.`,
							`There is a feast in ${by(seat(wed.to, wed.year))}. The house that rules ${name(wed.to)} takes in a child of ${parent.name} of ${name(wed.realm)}, ${number(age)} years old, and two neighbours are one family.`
						])
					),
					last.from > wed.year
						? scene(
								say(key, ['The last of the line', 'One left']),
								last.from,
								seat(id, last.from),
								`${t.heir(id, k)} ${t.aged(id, k)}, becomes ruler of ${r.name}, ${lie(home)}. ${last.name} ${kids ? `has ${number(kids)} child${kids > 1 ? 'ren' : ''}, and outlives ${kids > 2 ? 'them all' : kids > 1 ? 'both' : 'it'}` : 'will have no children'}.`
							)
						: null,
					scene(
						'The empty throne',
						r.ended,
						home,
						`${last.name} ${FATES[last.death]} after ${years(r.ended - last.from)} on the throne, and no heir is left. Then the old marriage counts. ${who(r.by, r.ended)} takes ${town(home)} without a fight, and ${r.name}, which has had ${number(size(r))} rulers of its own, is a part of ${to.name}.`,
						{ mood: 'dusk' }
					),
					rival
						? {
								...t.fight(rival),
								title: 'Another who wants it',
								text: t.war(rival, key, { first: 'Others have claims as well.' })
							}
						: null,
					away
						? scene(
								'It does not hold',
								away.founded,
								away.seat,
								`${later(away.founded - r.ended)} people in what was ${r.name} rise against ${ruler(r.by, away.founded)} ${BECAUSE[away.reason]}. ${away.rulers[0].name} leads them, and the country round ${by(away.seat)} is a realm again. It is called ${away.name}.`,
								{ wide: true }
							)
						: scene(
								'One realm',
								to.fate ? to.ended : doc.years,
								seat(r.by, to.ended),
								to.fate
									? `The land of ${r.name} never has a ruler of its own again. ${to.name} lasts for ${years(bond)} more, until it ${['', 'is conquered too', 'falls apart', 'goes to another house in its turn'][to.fate]}.`
									: `That was ${years(bond)} ago. ${ruler(r.by, doc.years)} rules ${to.name} today.`,
								{ wide: true }
							),
					t.remains(id)
				],
				tale: say(`${key}tale`, [
					`They say the last crown of ${r.name} was too heavy for anyone from ${to.name} to lift, and that it still lies where it was put down.`,
					`They say a cradle rocks by itself in ${by(home)} in the night before a ruler dies.`,
					`They say ${last.name} was offered a child by the winter, and sent it away because its hands were cold.`,
					`They say there were thirteen guests at every table of that wedding, and that someone counted them aloud.`,
					`They say swallows have not nested in the palace of ${by(home)} since the house died out, and that they will know the true heir.`
				])
			};
		};
		const weight = Math.log2(size(r)) + (rival ? 1.5 : 0) + (away ? 1.5 : 0);
		return [{ weight: weight / 7.2, realms: [id, r.by], tell }];
	});
}

/** What a ruler builds, by the contract's numbers; the name of the place follows. */
const WORKS = [
	'a ring of standing stones near',
	'a mound near',
	'a temple near',
	'walls round',
	'canals that bring water to the dry fields near',
	'a paved road that leads to',
	'a harbour with a light near',
	'a library in',
	'a fort near'
];

/** A child who came to rule, and did so for long. */
function children(t: Teller): Plot[] {
	const { doc, realms, wars, name, seat, by, lie, kin } = t;
	const found = realms.flatMap(({ rulers }, id) =>
		rulers.flatMap((r, k) =>
			r.from - r.born <= 12 &&
			t.until(id, k) - r.from >= 28 &&
			[1, 2].includes(rulers[k - 1]?.death)
				? { id, k, r, rulers }
				: []
		)
	);
	return found.flatMap(({ id, k, r, rulers }): Plot[] => {
		const [until, age, before] = [t.until(id, k), r.from - r.born, rulers[k - 1]];
		const [reign, grown] = [until - r.from, r.born + GROWN];
		const own = wars.filter(
			(w) => [w.attacker, w.defender].includes(id) && w.from >= r.from && w.from < until
		);
		const early = own.find((w) => w.defender === id && w.from < grown);
		const great = own
			.filter((w) => w.from >= grown && w.attacker === id)
			.sort((a, b) => b.won - a.won)[0];
		const work = doc.monuments.findIndex((m) => m.realm === id && m.ruler === k && m.what !== 1);
		const laws = doc.decrees.find((d) => d.realm === id && d.ruler === k && d.what === 0);
		if (!great && work < 0 && !laws) return [];
		const tell = (): Told => {
			const [key, built, home] = [name(id) + r.name, doc.monuments[work], seat(id, r.from)];
			const called = byname(doc, id, k);
			const foe = before.by >= 0 && before.by !== id ? name(before.by) : '';
			const loss = `${before.name} of ${name(id)} ${
				before.death === 1
					? `falls in battle${foe && ` against ${foe}`}`
					: `is murdered${foe ? `, and ${foe} is behind it` : before.by === id ? '' : ', and no one finds out by whom'}`
			}`;
			const aim = r.aim > 1 && AIMS[r.aim].replace('%s', name(Math.max(0, r.target)));
			const raised = Math.max(r.from, built?.year ?? 0);
			const small = age < 2 ? 'still in the cradle' : `${number(age)} years old`;
			const next = rulers[k + 1];
			return {
				title: say(key, [
					`The Child on the Throne`,
					`${r.name}, Who Ruled ${age < 2 ? 'from the Cradle' : `at ${upper(number(age))}`}`,
					`The Long Reign of ${r.name}`
				]),
				hook: say(`${key}hook`, [
					`${r.name} was ${small} when the throne of ${name(id)} fell empty, and would sit on it for ${years(reign)}.`,
					`The new ruler of ${name(id)} was ${small}. ${r.name} was to rule for ${years(reign)}.`
				]),
				chapters: [
					scene(
						'The empty throne',
						r.from,
						home,
						`${t.omen(r.from, id)} ${loss}. ${r.name}, ${kin(id, k)}, is ${small}. Others will rule from ${by(home)}, ${lie(home)}, until the child is grown.`,
						{ mood: 'night' }
					),
					early
						? {
								...t.fight(early),
								title: say(key, ['Wolves at the door', 'A weak hour']),
								text: t.war(early, key, {
									first: 'A realm with a child on the throne looks easy to take.'
								})
							}
						: null,
					scene(
						'Grown',
						grown,
						seat(id, grown),
						`At ${GROWN} ${r.name} begins to rule alone, and shows ${['a head for war', 'a good head', 'great faith', 'no great gift for anything'][r.gift]}. ${aim && !(r.done && r.done < grown) ? `What ${r.name} comes to want most is ${aim}.` : ''}`
					),
					great
						? {
								...t.fight(great),
								year: great.from,
								title: say(key, ['The war', 'Sword in hand']),
								text: t.war(great, key, {
									turn: 1,
									one: `At ${number(great.from - r.born)} ${r.name}`
								})
							}
						: null,
					laws
						? scene(
								'The laws',
								laws.year,
								seat(id, laws.year),
								`${laws.year < grown ? `Those who rule for ${r.name} have` : `${r.name} has`} the laws of ${name(id)} written down, so that the same is right in every town and under every judge.`
							)
						: null,
					built
						? scene(
								'Something to last',
								raised,
								built.cell,
								`${raised < grown ? `Those who rule for ${r.name} build` : `${r.name}, ${number(raised - r.born)} years old, builds`} ${WORKS[built.what]} ${by(built.cell)}. ${r.aim === 4 && raised >= grown ? `It is what ${r.name} has wanted most.` : ''}`,
								{ spot: `works/${work}` }
							)
						: null,
					scene(
						`After ${years(reign)}`,
						until,
						seat(id, until - 1),
						`${r.name} ${r.death ? FATES[r.death] : 'dies in bed'}${before.death === 2 && r.death === 2 ? ', as the one before was,' : ''} at the age of ${number(until - r.born)}. ${called ? `People remember ${r.name} ${called}.` : ''} ${next ? `${next.name}, ${kin(id, k + 1)}, is next${reign > 45 ? ', and few are alive who remember another ruler' : ''}.` : ''}`,
						{ mood: 'dusk' }
					),
					realms[id].fate ? t.remains(id) : t.today(id)
				],
				tale: say(`${key}tale`, [
					`They say ${r.name} was rocked to sleep by the wind, which sang of things that had not happened yet.`,
					`They say a wolf lay before the door for as long as ${r.name} was a child, and that no one knows who had let it in.`,
					`They say ${r.name} never took off the small crown, and that it grew.`,
					`They say ${before.name} came back every winter to look at the child, and stood by the fire until the first one in ${by(home)} woke.`,
					`They say ${r.name} asked the moon for a toy, got a sword, and was never heard to ask for anything again.`
				])
			};
		};
		const weight =
			reign / 20 +
			(before.death === 2 ? 1 : 0.5) +
			(early ? 1 : 0) +
			(great?.won > 2 ? 1.5 : 0) +
			(r.done ? 1 : 0) +
			(laws ? 1 : 0) +
			(work < 0 ? 0 : 0.5);
		return [{ weight: weight / 6.5, realms: [id], tell }];
	});
}

/** A place where a faith began, and what was built and fought for there. */
function shrines(t: Teller): Plot[] {
	const { doc, realms, wars, history, name, by, lie, where } = t;
	return doc.faiths.flatMap((f, id): Plot[] => {
		const most = Math.max(...f.pilgrims);
		const temple = doc.monuments.findIndex(
			(m) => m.what === 2 && m.cell === f.cell && m.year > f.founded
		);
		if (most < 2000 || temple < 0) return [];
		const work = doc.monuments[temple];
		const holy = wars.filter(
			(w) =>
				w.reason === 4 &&
				realms[w.attacker].rulers.findLast((r) => r.from <= w.from)?.faith === id &&
				history.owners(f.cell, w.from)[0] === w.defender
		);
		const tell = (): Told => {
			const [key, place, what] = [f.name + by(f.cell), by(f.cell), REVERES[f.reveres]];
			const shown = holy
				.toSorted((a, b) => b.dead - a.dead)
				.slice(0, 2)
				.sort((a, b) => t.fight(a).year - t.fight(b).year);
			const young = doc.faiths.find((g) => g.parent === id && g.cell !== f.cell);
			const top = f.pilgrims.indexOf(most) * doc.frame;
			const [, host] = history.owners(f.cell, top);
			const grown = work.raised.at(-1);
			const builder = realms[work.realm].rulers[work.ruler].name;
			const now = t.at(doc.years);
			const [lord, faith] = [now.realm[f.cell], now.faith[f.cell]];
			const still = history.pilgrims(f, doc.years);
			return {
				title: say(key, [
					`The Road to ${place}`,
					`Where ${f.name} Was First Prayed To`,
					`The Holy Place near ${place}`
				]),
				hook: say(`${key}hook`, [
					`A few villages near ${place} prayed to ${what}, and called it ${f.name}. In time ${count(most)} people a year would walk there.`,
					`${count(most)} pilgrims a year came to one place near ${place}. ${holy.length ? `${holy.length > 1 ? `${upper(number(holy.length))} wars were` : 'A war was'} fought for it.` : 'This is how it became holy.'}`
				]),
				chapters: [
					scene(
						'The first prayers',
						f.founded,
						f.cell,
						`${f.parent < 0 ? '' : `The people near ${place} believe in ${doc.faiths[f.parent].name}, until some find a way of their own.`} ${say(
							key,
							[
								`Near ${place}, ${lie(f.cell)}, people begin to pray to ${what}, and call it ${f.name}.`,
								`In ${where(f.cell)}, ${lie(f.cell)}, villagers near ${place} begin to pray to ${what}. The name they give it is ${f.name}.`
							]
						)} ${history.writes(f.cell, f.founded) ? 'Someone there can write, and takes it down.' : 'No one there can write, so the prayers are learnt by heart.'}`
					),
					scene(
						'The temple',
						work.year,
						f.cell,
						`${builder} of ${name(work.realm)} builds a temple there, ${years(work.year - f.founded)} after the first prayers. By now ${count(Math.max(10, history.pilgrims(f, work.year)))} pilgrims a year need a roof.`,
						{ spot: `works/${temple}` }
					),
					...shown.map((w, k) => ({
						...t.fight(w),
						title: k ? 'And once more' : 'A war for it',
						text: t.war(w, key, {
							turn: k,
							first: k
								? `${shown[0].defender === w.defender ? 'Still' : 'Now'} the holy place is in the hands of ${name(w.defender)}.`
								: `The place belongs to ${name(w.defender)}, and not all who pray there can bear that.`,
							last:
								w.to < doc.years && history.owners(f.cell, w.to + doc.step)[0] === w.attacker
									? 'The holy place is theirs.'
									: ''
						})
					})),
					young
						? scene(
								'Some go another way',
								young.founded,
								young.cell,
								`${t.apart(young.cell, f.cell)} km from the temple, near ${by(young.cell)}, people who believed in ${f.name} begin to pray to ${REVERES[young.reveres]} ${young.reveres === f.reveres ? 'in a way of their own' : 'instead'}. They call it ${young.name}, and their children will not walk to ${place} any more.`
							)
						: null,
					grown
						? scene(
								say(key, ['Generation after generation', 'Stone upon stone']),
								grown,
								f.cell,
								say(key, [
									`${upper(years(grown - work.year))} after ${builder} began it, the temple is ${GREATER[2][work.raised.length - 1]}. It has been made greater ${work.raised.length === 1 ? 'once' : work.raised.length === 2 ? 'twice' : `${number(work.raised.length)} times`}.`,
									`What ${builder} began has grown for ${years(grown - work.year)}. By now the temple is ${GREATER[2][work.raised.length - 1]}.`
								]),
								{ spot: `works/${temple}` }
							)
						: null,
					top < doc.years - 200
						? scene(
								'All roads lead there',
								top,
								f.cell,
								`${count(most)} pilgrims come in a year, more than ever before or after. ${host >= 0 ? `The place is ruled by ${t.who(host, top)}, and the town lives off those who come.` : ''}`
							)
						: null,
					scene(
						'Today',
						doc.years,
						f.cell,
						`${still > 50 ? `${count(still)} people a year ${still === most ? 'walk there, more than ever before' : 'still walk there'}.` : 'Hardly a pilgrim comes now.'} ${work.robbed ? `Of the temple only the lowest stones are left, since people took the others for their houses in ${dated(history, work.robbed)}.` : 'The temple stands.'} ${lord >= 0 ? `The place belongs to ${name(lord)}${faith === id || faith < 0 ? '' : `, and those who live there pray to ${doc.faiths[faith].name}`}.` : ''}`,
						{ spot: `works/${temple}` }
					)
				],
				tale: say(`${key}tale`, [
					`They say whoever walks to ${place} barefoot hears ${f.name} call them by a name they had before they were born.`,
					`They say a lamp burns under the temple that no one lit, and that the world will end on the day it goes out.`,
					`They say the first stone was carried to the temple by a hare, and that the builders were ashamed and brought the rest.`,
					`They say a thief once took a stone from there, and that it grew heavier with every step, until he sat down and became a stone himself.`,
					`They say ${f.name} comes to the temple once in every hundred years, as an old pilgrim with muddy feet, and is never let in first.`
				])
			};
		};
		const weight = Math.log10(most) + 1.2 * work.raised.length + 1.5 * Math.min(3, holy.length);
		return [{ weight: weight / 9.7, realms: [work.realm], tell }];
	});
}

/** People who live by a mountain that burns. */
function mountains(t: Teller): Plot[] {
	const { doc, history, name, by, where } = t;
	return t.volcanoes.flatMap((v): Plot[] => {
		const blasts = doc.disasters.filter((d) => d.blow === 1 && d.cell === v.cell && d.dead > 100);
		const dead = blasts.reduce((sum, d) => sum + d.dead, 0);
		if (dead < 1500) return [];
		const worst = blasts.toSorted((a, b) => b.dead - a.dead)[0];
		const holder = history.owners(v.cell, worst.year)[0];
		const tell = (): Told => {
			const key = v.name + worst.year;
			const shown = [
				blasts.find((d) => d.year < worst.year && d.year > worst.year - 1500),
				worst,
				blasts.findLast((d) => d.year > worst.year)
			].filter((d) => d !== undefined);
			const round = (year: number) =>
				t
					.at(year)
					.people.reduce(
						(sum, n, c) => (t.far(c, v.cell) < 2.5 * t.map.spacing ? sum + n : sum),
						0
					);
			const ash = doc.disasters.some((d) => d.blow === 7 && Math.abs(d.year - worst.year) < 3);
			const [back, lord] = [worst.year + 300, t.at(doc.years).realm[v.cell]];
			const erupt = (d: (typeof blasts)[number], k: number) =>
				scene(
					d === worst ? 'The mountain opens' : k ? 'Once more' : 'A warning',
					d.year,
					v.cell,
					`${k ? (d.year - shown[k - 1].year > 400 ? `${later(d.year - shown[k - 1].year)} no one ${k > 1 ? 'believes the old stories' : 'remembers that'}.` : `${later(d.year - shown[k - 1].year)} there are fields and villages again.`) : ''} ${say(
						key,
						[
							`${v.name} erupts, and ${count(d.dead)} people die under ash and falling stone.`,
							`${v.name} buries what generations have cleared and ploughed. ${count(d.dead)} people are dead.`,
							`The ground shakes, the sky goes dark, and ${v.name} erupts. ${count(d.dead)} people do not get away.`
						],
						k
					)} ${d === worst && ash ? 'Its ash dims the sun for years, and summers turn cold all over the world.' : ''}`,
					{ mood: 'night' }
				);
			return {
				title: say(key, [
					`The People below ${v.name}`,
					`${v.name} Wakes`,
					`Good Soil, Bad Mountain`
				]),
				hook: say(`${key}hook`, [
					`Little grows as well as the fields below ${v.name}. That is why people come back.`,
					`${v.name} has killed ${count(dead)} people that we know of, and there have always been others who came to plough there.`
				]),
				chapters: [
					scene(
						'The good soil',
						Math.max(0, shown[0].year - 50),
						v.cell,
						`${v.name} is a volcano in ${where(v.cell)}. Old ash makes some of the best soil there is, and ${count(round(Math.max(0, shown[0].year - 50)))} people live below it, near ${by(v.cell)}.`
					),
					...shown.map(erupt),
					back < doc.years
						? scene(
								'They come back',
								back,
								v.cell,
								`Three hundred years after the worst of it ${count(round(back))} people live round ${v.name}, ${round(back) > round(worst.year - 50) ? 'more than before' : 'still fewer than before'}.`
							)
						: null,
					scene(
						'Today',
						doc.years,
						v.cell,
						`${v.name} is quiet${v.active ? ', but not dead' : ''}. ${count(round(doc.years))} people live round it${lord >= 0 ? `, under the rule of ${name(lord)}` : ''}. It is ${years(doc.years - blasts.at(-1)!.year)} since it last woke and killed.`
					)
				],
				tale: say(`${key}tale`, [
					`They say a smith lives under ${v.name} who was never paid for his first sword, and that he strikes the anvil when he remembers it.`,
					`They say ${v.name} was a giant who swallowed the sun for a bet, and could not keep it down.`,
					`They say the dogs of ${by(v.cell)} leave three days before, and that whoever follows them lives.`,
					`They say a bride once walked up ${v.name} to cool it with her veil, and that the white smoke on still days is hers.`
				])
			};
		};
		const weight = Math.log10(dead) + blasts.length / 2;
		return [{ weight: weight / 7.1, realms: holder < 0 ? [] : [holder], tell }];
	});
}

/** A lake that came down with a mountain. */
function lakes(t: Teller): Plot[] {
	const { doc, history, by, where, name } = t;
	return doc.lakes.flatMap((l, k): Plot[] => {
		const [long, stands] = [l.to - l.from, l.to === doc.years];
		if (l.homeless < 60 || long < 40) return [];
		const holder = history.owners(l.cell, l.from)[0];
		const tell = (): Told => {
			const [key, place] = [by(l.cell) + l.from, by(l.cell)];
			const at = (year: number, title: string, text: string, mood?: Chapter['mood']) =>
				scene(title, year, l.cell, text, { spot: `lakes/${k}`, mood });
			const half = Math.min(150, Math.round(long / 2));
			return {
				title: say(key, [
					`The Village under the Water`,
					`The Lake That Was a Valley`,
					`The Drowned Valley near ${place}`
				]),
				hook: `A ${l.lava ? 'stream of lava' : 'landslide'} closed a valley near ${place}, and a lake rose over the homes of ${count(l.homeless)} people. ${stands ? 'It is still there.' : `It was there for ${years(long)}.`}`,
				chapters: [
					at(
						l.from - 1,
						'The valley',
						`In the high country near ${place}, in ${where(l.cell)}, people live where the ground is level: by the river, at the bottom of the valley. ${holder < 0 ? '' : `${name(holder)} rules them.`}`
					),
					at(
						l.from,
						l.lava ? 'The fire' : 'The slope',
						l.lava
							? `Lava runs into the valley, grows cold, and shuts it like a door. The river has nowhere to go.`
							: `The side of a mountain comes down across the valley. The river has nowhere to go.`,
						'night'
					),
					at(
						Math.min(l.to, l.from + 30),
						'The water rises',
						`Behind the dam the water climbs from field to field. ${count(l.homeless)} people carry away what they can, and watch their roofs go under.`
					),
					half > 60
						? at(
								l.from + half,
								'People of the lake',
								`${later(half)} no one alive has seen the valley. Dead trees still stand in the water.`
							)
						: null,
					stands
						? at(
								l.to,
								'Today',
								`The lake is ${years(long)} old now. ${count(t.at(l.to).people[l.cell])} people live in the country round it.`
							)
						: at(
								l.to,
								l.dead ? 'The dam breaks' : 'The lake goes',
								l.dead
									? `After ${years(long)} the dam gives way, and all the water goes down the valley at once. ${count(l.dead)} people die in the flood.`
									: `Mud has filled the lake little by little. After ${years(long)} there is level ground again, and deep under it the old fields.`,
								'dusk'
							)
				],
				tale: say(`${key}tale`, [
					`They say that on still nights one hears a village down there: a dog, a door, someone calling the children in.`,
					`They say a widow would not leave her house when the water came, and that her lamp is still lit at the bottom.`,
					`They say the mountain had asked for a cup of water, and no one near ${place} would bring it one.`
				])
			};
		};
		const weight = Math.log10(l.homeless) + Math.log10(1 + l.dead) / 2 + (stands ? 0.5 : 0);
		return [{ weight: weight / 3.2, realms: holder < 0 ? [] : [holder], tell }];
	});
}

/** A town that chose its own rulers. */
function freedoms(t: Teller): Plot[] {
	const { doc, realms, wars, name, by, lie, seat } = t;
	return realms.flatMap((r, id): Plot[] => {
		const chosen = r.rulers.filter((q) => q.kin === 4).length;
		if (r.order !== 1 || r.parent < 0 || chosen < 4) return [];
		const attacks = wars
			.filter((w) => w.defender === id && (!r.fate || w.to < r.ended))
			.sort((a, b) => b.dead - a.dead);
		const league = doc.leagues.find((l) => l.realms.includes(id));
		const tell = (): Told => {
			const key = r.name;
			const market = doc.markets.find((m) => m.cell === r.seat);
			const first = r.rulers.findIndex((q) => q.kin === 4);
			const friends = league?.realms.filter((q) => q !== id).map(name) ?? [];
			return {
				title: say(key, [
					`The Free Town of ${key}`,
					`No Crown in ${key}`,
					`How ${key} Ruled Itself`
				]),
				hook: `For ${years(r.ended - r.rulers[first].from)} the people of ${key} chose who ruled them, ${number(chosen)} rulers one after another, and no one was born to it.`,
				chapters: [
					scene(
						'They have had enough',
						r.founded,
						r.seat,
						`${upper(by(r.seat))}, ${lie(r.seat)}, belongs to ${name(r.parent)}${market ? `, and lives off ${GOODS[market.good]}` : ''}. Its people rise ${BECAUSE[r.reason]}. ${r.rulers[0].name} leads them, and they win: ${key} is a realm of its own.`
					),
					first > 0
						? scene(
								'The first choice',
								r.rulers[first].from,
								seat(id, r.rulers[first].from),
								`${r.rulers[first - 1].name} ${['is dead', 'has fallen in battle', 'has been murdered', 'has been overthrown', 'is gone'][r.rulers[first - 1].death]}, and the merchants do not ask who the heir is. They choose ${r.rulers[first].name}, and from now on they choose every time.`
							)
						: null,
					league && friends.length
						? scene(
								'The league',
								league.from,
								r.seat,
								`Alone a free town is easy prey. ${row([key, ...friends])} swear to stand by each other. ${league.to < doc.years ? `The league holds for ${years(league.to - league.from)}.` : 'They still do.'}`
							)
						: null,
					...attacks
						.slice(0, 2)
						.sort((a, b) => t.fight(a).year - t.fight(b).year)
						.map((w, k) => ({
							...t.fight(w),
							title: k ? 'They come again' : 'Someone wants it',
							text: t.war(w, key, { turn: k })
						})),
					t.end(id),
					r.fate ? t.remains(id) : null
				],
				tale: say(`${key}tale`, [
					`They say the crown of ${key} was melted down into a bell, and that it will not ring for anyone who was born to rule.`,
					`They say the town hall of ${key} had one chair too few on purpose, so that someone always had to stand and keep watch.`,
					`They say a king came to ${key} in disguise to see how it was done, and was chosen for the night watch.`
				])
			};
		};
		const weight = Math.log2(chosen) + Math.min(3, attacks.length) + (league ? 2 : 0);
		return [{ weight: weight / 9.2, realms: [id, r.parent], tell }];
	});
}

/** A conquered people that rose again. */
function risings(t: Teller): Plot[] {
	const { doc, realms, history, ruler, who, seat, by, lie, where, aged } = t;
	return realms.flatMap((r, id): Plot[] => {
		if (r.parent < 0 || size(r) < 8) return [];
		const lords = history.masters(r.seat).filter((m) => m.year < r.founded && m.realm >= 0);
		const old = lords.findLast(({ realm }) => realm !== r.parent)?.realm ?? -1;
		const [was, lord] = [realms[old], realms[r.parent]];
		if (was?.fate !== 1 || was.by !== r.parent || was.folk !== r.folk || size(was) < 8) return [];
		const under = r.founded - was.ended;
		if (under < 20 || under > 500) return [];
		const turned = lord.fate === 1 && lord.by === id;
		const tell = (): Told => {
			const [key, one] = [was.name + r.name, r.rulers[0].name];
			const early = doc.revolts.find(
				(v) =>
					v.realm === r.parent &&
					v.year > was.ended &&
					v.year < r.founded &&
					t.far(v.cell, r.seat) < 60
			);
			return {
				title: say(key, [
					`The Land That Rose Again`,
					`From ${was.name} to ${r.name}`,
					`${under} Years under ${lord.name}`
				]),
				hook: say(`${key}hook`, [
					`${lord.name} conquered ${was.name}. ${upper(years(under))} later the same country was free again, under another name.`,
					`${was.name} was gone for ${years(under)}. Then its people had had enough of ${lord.name}.`
				]),
				chapters: [
					scene(
						'The old realm',
						was.founded,
						was.seat,
						`${was.rulers[0].name}, ${aged(old, 0)}, founds ${was.name} round ${by(was.seat)}, ${lie(was.seat)} in ${where(was.seat)}. Its founders speak ${doc.folks[was.folk].name}. ${upper(number(size(was)))} rulers will follow one another there.`
					),
					t.end(old),
					early
						? scene(
								'Too early',
								early.year,
								early.cell,
								`Near ${by(early.cell)} people rise against ${ruler(r.parent, early.year)} ${BECAUSE[early.reason]}. It is too early. ${count(early.dead)} of them are killed.`,
								{ mood: 'dusk' }
							)
						: null,
					scene(
						'They rise',
						r.founded,
						r.seat,
						`${upper(years(under))} after the fall of ${was.name}, the country round ${by(r.seat)} rises against ${who(r.parent, r.founded)} ${BECAUSE[r.reason]}. ${one}, ${aged(id, 0)}, leads it, and ${early ? 'this time' : ''} it wins. They call their realm ${r.name}.`
					),
					turned
						? scene(
								'The tables are turned',
								lord.ended,
								seat(r.parent, lord.ended),
								`${who(id, lord.ended)} conquers ${lord.name}. The realm that had made ${was.name} a province is a province itself now.`,
								{ wide: true }
							)
						: null,
					...(r.fate ? [t.end(id), t.remains(id)] : [t.today(id)])
				],
				tale: say(`${key}tale`, [
					`They say the last ruler of ${was.name} buried the crown in a field, and that the corn there bowed when ${one} walked by.`,
					`They say grandmothers in ${by(r.seat)} taught the name of ${was.name} to starlings, so that it could not be forbidden.`,
					`They say no lord from ${lord.name} ever slept a whole night in ${by(r.seat)}, because the beds there remembered ${was.name}.`,
					`They say ${one} was born on the day ${was.name} fell, and waited in a hollow oak until it was time.`
				])
			};
		};
		const weight = Math.log2(size(was)) + Math.log2(size(r)) + (turned ? 3 : 0);
		return [{ weight: weight / 11.6, realms: [old, id, r.parent], tell }];
	});
}

/** A mine of silver or gems that one lord after another took. */
function mines(t: Teller): Plot[] {
	const { doc, realms, wars, history, name, who, by, lie, where } = t;
	return doc.mines.flatMap((m): Plot[] => {
		const lords = history
			.masters(m.cell)
			.filter((x) => x.realm >= 0 && x.year > m.opened && x.year <= m.closed);
		const long = m.closed - m.opened;
		const opener = history.owners(m.cell, m.opened + doc.step)[0];
		if (![2, 4].includes(m.metal) || lords.length < 2 || long < 100 || opener < 0) return [];
		const tell = (): Told => {
			const [place, open] = [by(m.cell), m.closed === doc.years];
			const key = place + m.opened;
			const thing = m.metal === 2 ? 'silver' : 'gems';
			const found =
				m.metal === 2 ? `${count(m.tonnes)} tonnes of silver and gold have come out of it` : '';
			const changes = lords.flatMap(({ realm, year }) => {
				const from = history.owners(m.cell, year)[0];
				if (from < 0) return [];
				const war = wars.find(
					(w) =>
						joins({ realm: w.attacker, to: w.defender }, from, realm) &&
						w.from <= year + doc.step &&
						w.to >= year - doc.step
				);
				const free =
					realms[realm].parent === from &&
					realms[realm].founded > year - doc.step &&
					realms[realm].founded < year + doc.step;
				const at = war && !free ? t.fight(war) : { year, cell: m.cell };
				return war || free ? { war: free ? undefined : war, realm, from, at } : [];
			});
			const shown = changes
				.toSorted((a, b) => (b.war?.dead ?? 500) - (a.war?.dead ?? 500))
				.filter((x, k, all) => x.war || all.findIndex((y) => !y.war) === k)
				.slice(0, 4)
				.sort((a, b) => a.at.year - b.at.year);
			const [, last] = history.owners(m.cell, m.closed);
			return {
				title: say(key, [
					`The ${upper(thing)} of ${place}`,
					`What Lay under ${place}`,
					`The Mine That Everyone Wanted`
				]),
				hook: `There ${m.metal === 2 ? 'was silver' : 'were gems'} in the ground near ${place}. In ${years(long)} the mine went from one lord to the next ${number(lords.length)} times.`,
				chapters: [
					scene(
						'The find',
						m.opened,
						m.cell,
						`Near ${place}, ${lie(m.cell)} in ${where(m.cell)}, people find ${thing}. The land belongs to ${who(opener, m.opened + doc.step)}, and so does what comes out of it.`
					),
					...shown.map(({ war, realm, from, at }, k) => {
						const title = ['A new lord', 'And another', 'And one more', 'The next'][k];
						const { rulers, reason } = realms[realm];
						const last = say(
							key,
							[
								`The mine goes from ${name(from)} to ${name(realm)}.`,
								`What is dug near ${place} now belongs to ${name(realm)}.`,
								`From now on the miners dig for ${name(realm)}, and no longer for ${name(from)}.`,
								`With the land ${name(realm)} has won the mine.`
							],
							k
						);
						const text = war
							? t.war(war, key, { turn: k, last })
							: `The miners’ country rises ${BECAUSE[reason]}. ${rulers[0].name} leads it, and from now on sends no ${thing} to anyone. ${last}`;
						return { ...at, title, text };
					}),
					open
						? scene(
								'Today',
								m.closed,
								m.cell,
								`The mine is still worked, and ${last >= 0 ? `belongs to ${name(last)}` : 'no realm owns it'}. ${found && `${found} so far.`}`
							)
						: scene(
								'The last load',
								m.closed,
								m.cell,
								`After ${years(long)} no one goes down there any more. ${last >= 0 ? `${who(last, m.closed)} is the last lord of the mine.` : ''} ${found && `${found}.`}`,
								{ mood: 'dusk' }
							),
					open
						? null
						: scene(
								'Today',
								doc.years,
								m.cell,
								`${count(t.at(doc.years).people[m.cell])} people live in that country. It is ${years(doc.years - m.closed)} since anyone dug there for ${thing}.`
							)
				],
				tale: say(`${key}tale`, [
					`They say small grey people knock in the walls down there: twice where there is ${m.metal === 2 ? 'silver' : 'a gem'}, and three times before the roof comes down.`,
					`They say the mountain only lent its ${thing}, and keeps a list of names.`,
					`They say a miner near ${place} once dug so deep that he heard someone digging towards him.`
				])
			};
		};
		return [{ weight: (lords.length + long / 200) / 26, realms: [opener], tell }];
	});
}

/** What struck a town in its worst year, by the contract's numbers. */
const BLOWS = [
	'The plague breaks out in the town',
	'Ash and stones from the volcano bury half the town',
	'The harvest fails, and people starve',
	'The earth shakes the houses down',
	'The river comes into the streets',
	'An enemy storms the town and burns it',
	'Raiders come over the border and plunder the town',
	'',
	'Soldiers whom no one has paid plunder the town'
];

/** The greatest town there is, from the first fires on. */
function hearths(t: Teller): Plot[] {
	const { doc, history, towns, name, who, lie, where } = t;
	const now = t.at(doc.years);
	const cell = [...towns.keys()]
		.filter((c) => inTown(now, c))
		.sort((a, b) => now.people[b] - now.people[a])[0];
	const lords = history.masters(cell ?? 0).filter(({ realm }) => realm >= 0);
	if (cell === undefined || !lords.length) return [];
	const tell = (): Told => {
		const key = towns.get(cell)!;
		const farms = Array.from({ length: doc.years / doc.frame }, (_, k) => k * doc.frame).find(
			(year) => history.craftAt(cell, year) >= 1
		);
		const market = doc.markets.find((m) => m.cell === cell);
		const blow = doc.disasters
			.filter((d) => d.cell === cell && d.dead > 200)
			.sort((a, b) => b.dead - a.dead)[0];
		const seats = doc.realms
			.flatMap((r, id) => {
				const from = r.seat === cell ? r.founded : r.moves.find((m) => m.cell === cell)?.year;
				return from === undefined ? [] : { ...r, id, from };
			})
			.sort((a, b) => size(b) - size(a));
		const great = seats[0];
		const wall = history.walls.get(cell) ?? Infinity;
		const [first, last, few] = [lords[0], lords.at(-1)!, history.first.people[cell]];
		return {
			title: say(key, [
				`How ${key} Came to Be`,
				`${key}, from the First Field`,
				`Ten Thousand Years of ${key}`
			]),
			hook: `Today ${count(now.people[cell])} people live in and around ${key}, more than in any other town. This is how it came about.`,
			chapters: [
				scene(
					'Before the town',
					0,
					cell,
					`${upper(lie(cell, true))}, in ${where(cell)}, there is no field and no house. ${few >= 1 ? `${count(few)} people wander through that country, hunt, gather, and move on.` : 'No one has ever lit a fire there.'}`
				),
				farms
					? scene(
							'The first field',
							farms,
							cell,
							`People stay now, and sow what they used to gather. Some ${count(t.at(farms).people[cell])} live in the country where ${key} will be.`
						)
					: null,
				scene(
					'The first lord',
					first.year,
					cell,
					`${who(first.realm, first.year)} is the first who rules there. ${lords.length > 1 ? `${upper(number(lords.length - 1))} times after that the place goes to another realm.` : 'It has never belonged to another realm.'}`
				),
				great &&
					scene(
						'The capital',
						great.from,
						cell,
						great.from === great.founded
							? `${great.name} begins here. ${great.rulers[0].name}, its founder, rules it from ${key}.`
							: `${t.ruler(great.id, great.from)} moves here with the whole court, and ${great.name} is ruled from ${key}.`
					),
				market
					? scene(
							market.port ? 'The ships' : 'The market',
							market.from,
							cell,
							`${key} begins to live off trade. ${market.port ? 'Ships' : 'Carts'} carry ${GOODS[market.good]} through it, ${market.silted ? `until silt closes the harbour in ${dated(history, market.silted)}` : market.to === doc.years ? 'and still do' : `until trade finds other roads in ${dated(history, market.to)}`}.`
						)
					: null,
				blow
					? scene(
							'The worst year',
							blow.year,
							cell,
							`${BLOWS[blow.blow]}. ${count(blow.dead)} people die${blow.blow ? '' : ' of it, there and wherever it goes from there'}.`,
							{ mood: 'dusk' }
						)
					: null,
				scene(
					'Today',
					doc.years,
					cell,
					`${last.realm === now.realm[cell] ? `${key} has belonged to ${name(last.realm)} since ${dated(history, last.year)}` : `No realm rules ${key}`}${wall < doc.years ? `, and has had walls since ${dated(history, wall)}` : ''}. ${seats.length > 1 ? `${upper(number(seats.length))} realms have been ruled from it.` : ''}`
				)
			],
			tale: say(`${key}tale`, [
				`They say the first who stopped there had lost their way, and that ${key} means “here, then” in a language no one speaks any more.`,
				`They say a hearth in ${key} has burnt since before there were houses, and that it is passed from cellar to cellar so that no lord can find it.`,
				`They say a heron showed the first ones where to build, and that it comes back every spring to see what they have done to the place.`
			])
		};
	};
	const weight = 0.7 + Math.min(0.6, now.people[cell] / 200_000);
	return [{ weight, realms: [lords.at(-1)!.realm], tell }];
}

/** All kinds of stories there are. */
export const PLOTS = [
	...[falls, feuds, vows, knives, betrayals, cities, plagues, heirs],
	...[children, shrines, mountains, lakes, freedoms, risings, mines, hearths]
];
