import { Injectable, signal } from '@angular/core';
// No HTTP/JSON server; manage rooms fully in-memory with localStorage persistence

export interface Room {
	id: number; // unique id for json-server
	roomNumber: number; // e.g., 101, 1001
	floor: number; // 1..10
	indexOnFloor: number; // 1..10 (or 1..7 for floor 10), left to right
	occupied: boolean;
}

export interface BookingResult {
	selectedRoomIds: number[];
	totalTravelMinutes: number;
}

@Injectable({ providedIn: 'root' })
export class BookingService {
	private readonly storageKey = 'hotel-booking-rooms';
	readonly rooms = signal<Room[]>([]);
	readonly lastBookedIds = signal<Set<number>>(new Set());
	private useOffline = false;

	constructor() {}

	async loadRooms(): Promise<void> {
		const saved = localStorage.getItem(this.storageKey);
		if (saved) {
			this.rooms.set(JSON.parse(saved));
			return;
		}
		await this.seedRooms();
	}

	private generateRooms(): Room[] {
		const generated: Room[] = [];
		let idCounter = 1;
		for (let floor = 1; floor <= 10; floor++) {
			const count = floor === 10 ? 7 : 10;
			for (let idx = 1; idx <= count; idx++) {
				const roomNumber = floor === 10 ? 1000 + idx : floor * 100 + idx;
				generated.push({
					id: idCounter++,
					roomNumber,
					floor,
					indexOnFloor: idx,
					occupied: false,
				});
			}
		}
		return generated;
	}

	private async seedRooms(): Promise<void> {
		const rooms = this.generateRooms();
		this.rooms.set(rooms);
		localStorage.setItem(this.storageKey, JSON.stringify(rooms));
	}

	async resetAll(): Promise<void> {
		const updated = this.rooms().map((r) => ({ ...r, occupied: false }));
		this.rooms.set(updated);
		localStorage.setItem(this.storageKey, JSON.stringify(updated));
		this.lastBookedIds.set(new Set());
	}

	async randomizeOccupancy(seedRatio = 0.35): Promise<void> {
		const updated = this.rooms().map((r) => ({ ...r, occupied: Math.random() < seedRatio }));
		this.rooms.set(updated);
		localStorage.setItem(this.storageKey, JSON.stringify(updated));
		this.lastBookedIds.set(new Set());
	}

	async bookRooms(requestedCount: number): Promise<BookingResult | null> {
		if (requestedCount < 1 || requestedCount > 5) return null;
		const rooms = this.rooms();
		const free = rooms.filter((r) => !r.occupied);
		if (free.length < requestedCount) return null;

		const allocation = this.findOptimalAllocation(free, requestedCount);
		if (!allocation) return null;

		// Persist booking to localStorage
		this.rooms.set(
			this.rooms().map((r) =>
				allocation.selectedRoomIds.includes(r.id) ? { ...r, occupied: true } : r
			)
		);
		localStorage.setItem(this.storageKey, JSON.stringify(this.rooms()));
		this.lastBookedIds.set(new Set(allocation.selectedRoomIds));
		return allocation;
	}

	private findOptimalAllocation(freeRooms: Room[], count: number): BookingResult | null {
		// Organize by floor → sorted by index
		const byFloor = new Map<number, Room[]>();
		for (const r of freeRooms) {
			const list = byFloor.get(r.floor) ?? [];
			list.push(r);
			byFloor.set(r.floor, list);
		}
		for (const list of byFloor.values()) {
			list.sort((a, b) => a.indexOnFloor - b.indexOnFloor);
		}

		// 1) Try same-floor booking first
		let bestSame: { ids: number[]; span: number } | null = null;
		for (const [floor, list] of byFloor) {
			if (list.length < count) continue;
			const candidate = this.bestGroupOnFloor(list, count);
			if (!candidate) continue;
			if (!bestSame || candidate.span < bestSame.span) {
				bestSame = { ids: candidate.ids, span: candidate.span };
			}
		}
		if (bestSame) {
			return { selectedRoomIds: bestSame.ids, totalTravelMinutes: bestSame.span };
		}

		// 2) Cross-floor: enumerate combinations with pruning
		const floors = Array.from(byFloor.keys()).sort((a, b) => a - b);
		interface Choice { floor: number; k: number; ids: number[]; span: number }
		const perFloorChoices: Choice[][] = floors.map((f) => {
			const list = byFloor.get(f)!;
			const choices: Choice[] = [{ floor: f, k: 0, ids: [], span: 0 }];
			const maxK = Math.min(list.length, count);
			for (let k = 1; k <= maxK; k++) {
				const best = this.bestGroupOnFloor(list, k);
				if (best) choices.push({ floor: f, k, ids: best.ids, span: best.span });
			}
			return choices;
		});

		let best: { ids: number[]; cost: number } | null = null;

		function dfs(idx: number, remaining: number, usedFloors: number[], ids: number[], spanSum: number) {
			if (remaining === 0) {
				const minF = Math.min(...usedFloors);
				const maxF = Math.max(...usedFloors);
				const vertical = usedFloors.length === 0 ? 0 : 2 * (maxF - minF);
				const cost = spanSum + vertical;
				if (!best || cost < best.cost) best = { ids: [...ids], cost };
				return;
			}
			if (idx >= perFloorChoices.length) return;
			// Prune: maximal rooms we can still take across remaining floors
			let maxPossible = 0;
			for (let j = idx; j < perFloorChoices.length; j++) {
				maxPossible += perFloorChoices[j].reduce((m, c) => Math.max(m, c.k), 0);
			}
			if (maxPossible < remaining) return;

			const floorChoices = perFloorChoices[idx];
			// Explore choices with preference to same-floor (higher k) but also allow zero to skip
			const sorted = [...floorChoices].sort((a, b) => b.k - a.k || a.span - b.span);
			for (const c of sorted) {
				if (c.k > remaining) continue;
				dfs(
					idx + 1,
					remaining - c.k,
					c.k > 0 ? [...usedFloors, c.floor] : [...usedFloors],
					c.k > 0 ? [...ids, ...c.ids] : ids,
					spanSum + c.span
				);
			}
		}

		dfs(0, count, [], [], 0);
		if (!best) {
			// Greedy fallback: pick earliest rooms across lowest floors to guarantee a booking
			const sorted = [...freeRooms].sort((a, b) => a.floor - b.floor || a.indexOnFloor - b.indexOnFloor);
			const pick = sorted.slice(0, count);
			const grouped = new Map<number, Room[]>();
			for (const r of pick) {
				const arr = grouped.get(r.floor) ?? [];
				arr.push(r);
				grouped.set(r.floor, arr);
			}
			let spanSum = 0;
			for (const arr of grouped.values()) {
				arr.sort((a, b) => a.indexOnFloor - b.indexOnFloor);
				spanSum += arr[arr.length - 1].indexOnFloor - arr[0].indexOnFloor;
			}
			const floorsUsed = Array.from(grouped.keys());
			const vertical = floorsUsed.length ? 2 * (Math.max(...floorsUsed) - Math.min(...floorsUsed)) : 0;
			return { selectedRoomIds: pick.map((r) => r.id), totalTravelMinutes: spanSum + vertical };
		}
		const bestFinal = best as { ids: number[]; cost: number };
		return { selectedRoomIds: bestFinal.ids, totalTravelMinutes: bestFinal.cost };
	}

	private bestGroupOnFloor(list: Room[], k: number): { ids: number[]; span: number } | null {
		if (list.length < k) return null;
		let bestSpan = Number.POSITIVE_INFINITY;
		let bestStartIndex = Number.POSITIVE_INFINITY;
		let bestIds: number[] | null = null;
		for (let i = 0; i + k - 1 < list.length; i++) {
			const group = list.slice(i, i + k);
			const span = group[group.length - 1].indexOnFloor - group[0].indexOnFloor;
			const start = group[0].indexOnFloor;
			if (span < bestSpan || (span === bestSpan && start < bestStartIndex)) {
				bestSpan = span;
				bestStartIndex = start;
				bestIds = group.map((r) => r.id);
			}
		}
		return bestIds ? { ids: bestIds, span: bestSpan } : null;
	}
}

function bestIndexStart(ids: number[], list: Room[]): number {
	if (ids.length === 0) return 0;
	const firstId = ids[0];
	return list.findIndex((r) => r.id === firstId);
}


