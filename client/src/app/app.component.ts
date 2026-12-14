import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ReservationWorkflow } from './reservation-workflow';

@Component({
  selector: 'bowling-root', standalone: true, imports: [FormsModule],
  template: `
    <main class="page-shell">
      <header class="topbar"><a class="brand" href="#top"><span class="brand-mark">●</span> U KUŽELKY</a><span class="hours"><i></i> Otevřeno každý den · 13:00–22:00</span></header>
      <section id="top" class="hero"><div class="hero-copy"><p class="eyebrow">ČAS NA DOBROU HRU</p><h1>Vaše dráha.<br><em>Váš večer.</em></h1><p class="intro">Vyberte si termín, pozvěte partu a zbytek nechte na nás.</p><div class="hero-note"><span>4</span><div><b>dráhy na vás čekají</b><small>Rezervace od 30 minut</small></div></div></div><div class="hero-art" aria-hidden="true"><div class="orb orb-one"></div><div class="orb orb-two"></div><div class="lane-lines"></div><div class="pin pin-a">●</div><div class="pin pin-b">●</div><div class="pin pin-c">●</div><div class="hero-caption">STRIKE<br><span>YOUR NIGHT</span></div></div></section>
      <section class="booking-layout" aria-label="Rezervace bowlingové dráhy">
        <div class="booking-card"><div class="card-heading"><div><p class="eyebrow">REZERVACE</p><h2>Naplánujte si hru</h2></div><span class="step">01 <i>/ 01</i></span></div>
          <form (ngSubmit)="submit()"><fieldset class="booking-fields" [disabled]="formLocked">
            <label class="field-label" for="booking-date">Kdy dorazíte?</label><input id="booking-date" type="date" [(ngModel)]="date" name="date" [min]="today" (change)="loadDate()" required>
            <div class="field-label lanes-label">Vyberte dráhu <span>Vyberte jednu i více</span></div>
            <div class="lane-picker">@for (lane of lanes; track lane) {<button type="button" class="lane-option" [class.selected]="selectedLanes.includes(lane)" [attr.aria-pressed]="selectedLanes.includes(lane)" (click)="toggleLane(lane)"><span class="lane-number">{{lane}}</span><span class="lane-state">{{laneState(lane)}}</span><span class="lane-check">{{selectedLanes.includes(lane) ? '✓' : '+'}}</span></button>}</div>
            <div class="time-grid"><div><label class="field-label" for="start-time">Začátek</label><select id="start-time" [(ngModel)]="start" name="start" (ngModelChange)="adjustDuration()">@for (time of startTimes; track time) {<option [value]="time">{{time}}</option>}</select></div><div><label class="field-label" for="duration">Délka hry</label><select id="duration" [(ngModel)]="duration" name="duration">@for (minutes of durations; track minutes) {<option [ngValue]="minutes">{{durationLabel(minutes)}}</option>}</select></div></div>
            <p class="availability" [class.busy]="selectedIsBusy"><span></span>{{availabilityText}}</p><button class="submit-button" type="submit" [disabled]="!canSubmit">{{workflow.submitting ? 'Odesílám…' : workflow.loading ? 'Načítám…' : 'Potvrdit rezervaci'}} <span>↗</span></button><p class="form-footnote">Pokračováním potvrzujete vybraný termín. Platba na místě.</p></fieldset>
          </form>
          @if (workflow.error) {<div class="notice error" role="alert">{{workflow.error}}</div>}
          @if (workflow.confirmation) {<div class="notice success" role="status">{{workflow.confirmation}}</div>}
        </div>
        <aside class="availability-card"><div class="availability-title"><div><p class="eyebrow">PŘEHLED DNE</p><h2>Dostupnost drah</h2></div><span class="date-chip">{{displayDate}}</span></div><p class="schedule-hint">Obsazené časy pro zvolený den</p>
          @if (workflow.loading) {<p class="empty-state">Načítám dostupnost…</p>}
          @else if (!workflow.availabilityKnown) {<p class="empty-state" role="status">Dostupnost není ověřená. Zkuste načtení znovu.</p>}
          @else if (workflow.reservations.length === 0) {<div class="empty-state"><span>✳</span><b>Zatím je volno</b><small>Buďte první, kdo si dnes zahraje.</small></div>}
          @else {<div class="reservation-list">@for (reservation of workflow.reservations; track reservation.id) {<div class="reservation-row"><span class="reservation-time">{{reservation.start}}<small>do {{reservation.end}}</small></span><span class="reservation-lanes"><span class="mini-lanes">@for (lane of reservation.lanes; track lane) {<i [class]="'lane-dot lane-' + lane">{{lane}}</i>}</span><small>{{laneNames(reservation.lanes)}}</small></span><span class="busy-pill">Obsazeno</span></div>}</div>}
          @if (workflow.availabilityKnown && !workflow.loading) {<div class="schedule-key"><span><i class="key-dot free"></i> Volná dráha</span><span><i class="key-dot occupied"></i> Obsazená</span></div>}<div class="example"><span class="example-icon">✦</span><p><b>Hrajte společně</b><small>Vyberte více drah najednou.<br>Například dráhy 1–3 na 3 hodiny.</small></p></div>
        </aside>
      </section><footer><span>© 2026 Bowling U Kuželky</span><span>Čtyři dráhy. Spousta zážitků.</span><a href="mailto:info@ukuzelky.cz">Máte dotaz? Napište nám</a></footer>
    </main>`
})
export class AppComponent implements OnInit {
  workflow = new ReservationWorkflow();
  readonly lanes = [1, 2, 3, 4];
  readonly today = this.localDate(new Date());
  readonly startTimes = Array.from({ length: 18 }, (_, i) => this.time(13 * 60 + i * 30));
  date = this.today;
  get displayDate(): string { const [year, month, day] = this.date.split('-'); return `${Number(day)}. ${Number(month)}. ${year}`; }
  start = '15:00';
  duration = 60;
  selectedLanes = [1];
  durations = this.getDurations(this.start);

  ngOnInit(): void { void this.loadDate(); }
  async loadDate(): Promise<void> { await this.workflow.refresh(this.date); }
  toggleLane(lane: number): void { this.selectedLanes = this.selectedLanes.includes(lane) ? this.selectedLanes.filter(value => value !== lane) : [...this.selectedLanes, lane].sort((a, b) => a - b); }
  adjustDuration(): void { this.durations = this.getDurations(this.start); if (!this.durations.includes(this.duration)) this.duration = this.durations[0] ?? 30; }
  get formLocked(): boolean { return this.workflow.submitting || this.workflow.loading; }
  get canSubmit(): boolean { return this.workflow.availabilityKnown && !this.workflow.loading && !this.workflow.submitting && this.selectedLanes.length > 0 && !this.selectedIsBusy; }
  get selectedIsBusy(): boolean {
    const end = this.time(this.toMinutes(this.start) + this.duration);
    return this.workflow.reservations.some(item => item.start < end && this.start < item.end && item.lanes.some(lane => this.selectedLanes.includes(lane)));
  }
  get availabilityText(): string {
    if (this.workflow.loading) return 'Načítám dostupnost…';
    if (!this.workflow.availabilityKnown) return 'Dostupnost není ověřená; rezervaci nyní nelze potvrdit.';
    if (!this.selectedLanes.length) return 'Vyberte alespoň jednu dráhu.';
    return this.selectedIsBusy ? 'V tomto čase je vybraná dráha obsazená.' : 'Všechny vybrané dráhy jsou volné.';
  }
  laneBusy(lane: number): boolean { return this.workflow.reservations.some(item => item.lanes.includes(lane)); }
  laneState(lane: number): string { return !this.workflow.availabilityKnown ? (this.workflow.loading ? 'Načítání…' : 'Neověřeno') : this.laneBusy(lane) ? 'Částečně obsazeno' : 'Volná'; }
  durationLabel(minutes: number): string { return minutes % 60 === 0 ? `${minutes / 60} ${minutes === 60 ? 'hodina' : 'hodiny'}` : `${Math.floor(minutes / 60) ? `${Math.floor(minutes / 60)} hod. ` : ''}30 min`; }
  laneNames(lanes: number[]): string { return lanes.map(lane => `Dráha ${lane}`).join(' · '); }
  async submit(): Promise<void> {
    if (!this.canSubmit) return;
    await this.workflow.reserve({ date: this.date, start: this.start, end: this.time(this.toMinutes(this.start) + this.duration), lanes: [...this.selectedLanes].sort((a, b) => a - b) });
  }
  private getDurations(start: string): number[] { return Array.from({ length: Math.floor((22 * 60 - this.toMinutes(start)) / 30) }, (_, i) => (i + 1) * 30); }
  private toMinutes(time: string): number { const [hours, minutes] = time.split(':').map(Number); return hours * 60 + minutes; }
  private time(minutes: number): string { return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`; }
  private localDate(date: Date): string { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }
}
