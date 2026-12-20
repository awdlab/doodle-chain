import { TestBed } from '@angular/core/testing';
import type { MaintenanceNotice } from '@awdlab/account/maintenance';
import { TranslateService } from '@shared/i18n/translate.service';

import { MAINTENANCE, MaintenanceBanner } from './maintenance-banner';

describe('MaintenanceBanner', () => {
  const FROM = Date.parse('2026-12-22T13:00:00Z');
  const UNTIL = Date.parse('2026-12-22T14:00:00Z');
  const notice = (over: Partial<MaintenanceNotice>): MaintenanceNotice => ({
    message: 'Moving to a new server.',
    from: FROM,
    until: UNTIL,
    block: false,
    active: false,
    ...over,
  });

  const render = async (n: MaintenanceNotice | null) => {
    const asked: string[] = [];
    TestBed.configureTestingModule({
      providers: [{ provide: MAINTENANCE, useValue: async (p: string) => (asked.push(p), n) }],
    });
    await TestBed.inject(TranslateService).ready;
    const f = TestBed.createComponent(MaintenanceBanner);
    await f.whenStable();
    f.detectChanges();
    return { el: f.nativeElement as HTMLElement, asked };
  };
  afterEach(() => TestBed.resetTestingModule());

  it('asks ops about doodle and shows nothing without a notice', async () => {
    const { el, asked } = await render(null);
    expect(asked).toEqual(['doodle']);
    expect(el.textContent!.trim()).toBe('');
  });

  it('announces a planned window with its time and message', async () => {
    const { el } = await render(notice({}));
    expect(el.querySelector('[role=status]')!.textContent).toContain('Maintenance planned');
    expect(el.textContent).toContain('Moving to a new server.');
  });

  it('says when maintenance is running, as a banner, or as an overlay when it blocks', async () => {
    const { el } = await render(notice({ active: true }));
    expect(el.textContent).toContain('Maintenance in progress');
    expect(el.querySelector('.overlay')).toBeNull();
    TestBed.resetTestingModule();
    const blocked = await render(notice({ active: true, block: true }));
    expect(blocked.el.querySelector('.overlay [role=alert]')!.textContent).toContain(
      'Moving to a new server.'
    );
  });
});
