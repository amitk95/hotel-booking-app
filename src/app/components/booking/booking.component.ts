import { Component, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BookingService, Room } from '../../services/booking.service';

@Component({
	selector: 'app-booking',
	standalone: true,
	imports: [CommonModule, FormsModule],
	templateUrl: './booking.component.html',
	styleUrls: ['./booking.component.scss'],
})
export class BookingComponent {
	private readonly booking = inject(BookingService);

	readonly rooms = this.booking.rooms;
	readonly lastBookedIds = this.booking.lastBookedIds;
	requestedRooms = signal<number>(1);
	busy = signal<boolean>(false);
	message = signal<string>('');

	constructor() {
		effect(() => {
			void this.init();
		});
	}

	async init(): Promise<void> {
		if (this.rooms().length === 0) {
			this.busy.set(true);
			await this.booking.loadRooms();
			this.busy.set(false);
		}
	}

	readonly floors = computed(() => {
		const map = new Map<number, Room[]>();
		for (const r of this.rooms()) {
			const list = map.get(r.floor) ?? [];
			list.push(r);
			map.set(r.floor, list);
		}
		return Array.from(map.entries())
			.sort((a, b) => a[0] - b[0])
			.map(([floor, rooms]) => ({ floor, rooms: rooms.sort((a, b) => a.indexOnFloor - b.indexOnFloor) }));
	});

	roomClasses(r: Room): string {
		const booked = this.lastBookedIds().has(r.id);
		return [
			r.occupied ? 'occupied' : 'free',
			booked ? 'booked-now' : '',
		].join(' ');
	}

	async onBook(): Promise<void> {
		const k = this.requestedRooms();
		if (k < 1 || k > 5) {
			this.message.set('Enter between 1 and 5 rooms.');
			return;
		}
		this.busy.set(true);
		const result = await this.booking.bookRooms(k);
		this.busy.set(false);
		if (!result) {
			this.message.set('Not enough free rooms; try a smaller number or Reset/Random.');
			return;
		}
		this.message.set(`Booked ${k} room(s). Total travel time: ${result.totalTravelMinutes} min.`);
	}

	async onReset(): Promise<void> {
		this.busy.set(true);
		await this.booking.resetAll();
		this.busy.set(false);
		this.message.set('Reset completed.');
	}

	async onRandom(): Promise<void> {
		this.busy.set(true);
		await this.booking.randomizeOccupancy();
		this.busy.set(false);
		this.message.set('Random occupancy generated.');
	}
}


