export interface Reservation { id: string; date: string; start: string; end: string; lanes: number[]; }
export interface ReservationInput { date: string; start: string; end: string; lanes: number[]; }
export type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

/** Keeps the API contract and conflict recovery independent of the view. */
export class ReservationWorkflow {
  reservations: Reservation[] = [];
  loading = false;
  error = '';
  confirmation = '';
  constructor(private readonly request: Fetcher = (input, init) => fetch(input, init)) {}

  async refresh(date: string): Promise<void> {
    this.loading = true;
    this.error = '';
    this.reservations = [];
    try {
      const response = await this.request(`/api/reservations?date=${encodeURIComponent(date)}`);
      if (!response.ok) throw new Error('Dostupnost se nepodařilo načíst. Zkuste to prosím znovu.');
      this.reservations = await response.json() as Reservation[];
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Nepodařilo se spojit se serverem.';
    } finally { this.loading = false; }
  }

  async reserve(input: ReservationInput): Promise<boolean> {
    this.error = ''; this.confirmation = '';
    try {
      const response = await this.request('/api/reservations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
      if (response.status === 409) {
        await this.refresh(input.date);
        this.error = this.error ? 'Termín se právě obsadil a dostupnost se nepodařilo načíst.' : 'Tento termín se právě obsadil. Dostupnost byla obnovena — vyberte jiný čas nebo dráhu.';
        return false;
      }
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error || 'Rezervaci se nepodařilo vytvořit. Zkontrolujte údaje a zkuste to znovu.');
      }
      const created = await response.json() as Reservation;
      this.reservations = [...this.reservations, created].sort((a, b) => a.start.localeCompare(b.start));
      this.confirmation = `Rezervace potvrzena: ${created.lanes.map(lane => `dráha ${lane}`).join(', ')}, ${created.start}–${created.end}.`;
      return true;
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Nepodařilo se spojit se serverem.';
      return false;
    }
  }
}
