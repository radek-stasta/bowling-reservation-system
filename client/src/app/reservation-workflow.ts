export interface Reservation { id: string; date: string; start: string; end: string; lanes: number[]; }
export interface ReservationInput { date: string; start: string; end: string; lanes: number[]; }
export type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

/** Keeps the API contract and conflict recovery independent of the view. */
export class ReservationWorkflow {
  reservations: Reservation[] = [];
  loading = false;
  submitting = false;
  availabilityKnown = false;
  error = '';
  confirmation = '';
  private activeDate: string | null = null;
  private refreshVersion = 0;

  constructor(private readonly request: Fetcher = (input, init) => fetch(input, init)) {}

  async refresh(date: string): Promise<void> {
    const version = ++this.refreshVersion;
    this.activeDate = date;
    this.loading = true;
    this.availabilityKnown = false;
    this.error = '';
    this.confirmation = '';
    this.reservations = [];
    try {
      const response = await this.request(`/api/reservations?date=${encodeURIComponent(date)}`);
      if (!response.ok) throw new Error('Dostupnost se nepodařilo načíst. Zkuste to prosím znovu.');
      const reservations = await response.json() as Reservation[];
      if (version !== this.refreshVersion) return;
      this.reservations = reservations;
      this.availabilityKnown = true;
    } catch (error) {
      if (version !== this.refreshVersion) return;
      this.error = error instanceof Error ? error.message : 'Nepodařilo se spojit se serverem.';
    } finally {
      if (version === this.refreshVersion) this.loading = false;
    }
  }

  async reserve(input: ReservationInput): Promise<boolean> {
    if (this.submitting || this.loading || (this.activeDate !== null && this.activeDate !== input.date) || !this.availabilityKnown) return false;
    const version = this.refreshVersion;
    this.submitting = true;
    this.error = ''; this.confirmation = '';
    try {
      const response = await this.request('/api/reservations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
      if (response.status === 409) {
        if (version === this.refreshVersion && this.activeDate === input.date) {
          const conflictRefreshVersion = this.refreshVersion + 1;
          await this.refresh(input.date);
          if (conflictRefreshVersion === this.refreshVersion && this.activeDate === input.date) {
            this.error = this.availabilityKnown
              ? 'Tento termín se právě obsadil. Dostupnost byla obnovena — vyberte jiný čas nebo dráhu.'
              : 'Termín se právě obsadil a dostupnost se nepodařilo načíst.';
          }
        }
        return false;
      }
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error || 'Rezervaci se nepodařilo vytvořit. Zkontrolujte údaje a zkuste to znovu.');
      }
      const created = await response.json() as Reservation;
      if (version === this.refreshVersion && this.activeDate === input.date && this.availabilityKnown) {
        this.reservations = [...this.reservations, created].sort((a, b) => a.start.localeCompare(b.start));
        this.confirmation = `Rezervace potvrzena: ${created.lanes.map(lane => `dráha ${lane}`).join(', ')}, ${created.start}–${created.end}.`;
      }
      return true;
    } catch (error) {
      if (version === this.refreshVersion && this.activeDate === input.date) {
        this.error = error instanceof Error ? error.message : 'Nepodařilo se spojit se serverem.';
      }
      return false;
    } finally { this.submitting = false; }
  }
}
