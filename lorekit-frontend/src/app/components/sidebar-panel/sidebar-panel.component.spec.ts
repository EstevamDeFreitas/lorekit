import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { provideRouter } from '@angular/router';
import { WorldListComponent } from '../../pages/world/world-list/world-list.component';
import { MoodboardListComponent } from '../../pages/moodboards/moodboard-list/moodboard-list.component';
import { WorldService } from '../../services/world.service';
import { WorldStateService } from '../../services/world-state.service';
import { MoodboardService } from '../../services/moodboard.service';
import { TabManagerService } from '../../services/tab-manager.service';
import { SidebarPanelComponent } from './sidebar-panel.component';

describe('SidebarPanelComponent lifecycle', () => {
  it('stops responding to layout changes after destruction', async () => {
    const layoutChanges = new Subject<any>();

    await TestBed.configureTestingModule({
      imports: [SidebarPanelComponent],
      providers: [{
        provide: TabManagerService,
        useValue: {
          layout$: layoutChanges.asObservable(),
          toggleSidebar: jasmine.createSpy('toggleSidebar'),
        },
      }],
    }).compileComponents();

    const fixture: ComponentFixture<SidebarPanelComponent> =
      TestBed.createComponent(SidebarPanelComponent);
    const loadSection = spyOn<any>(fixture.componentInstance, 'loadSection').and.resolveTo();
    fixture.detectChanges();

    layoutChanges.next({ activeSidebarSection: 'documents', sidebarVisible: true });
    expect(loadSection).toHaveBeenCalledTimes(1);

    fixture.destroy();
    layoutChanges.next({ activeSidebarSection: 'characters', sidebarVisible: true });

    expect(loadSection).toHaveBeenCalledTimes(1);
  });
});

describe('Entity sidebar appearance', () => {
  beforeEach(() => {
    const worlds = [{ id: 'a', name: 'Aurora', Personalization: { contentJson: '{"color":"#008866"}' } }];
    TestBed.configureTestingModule({
      imports: [WorldListComponent, MoodboardListComponent],
      providers: [
        provideRouter([]),
        { provide: WorldService, useValue: { getWorlds: () => worlds } },
        { provide: WorldStateService, useValue: { currentWorld$: of(null) } },
        { provide: MoodboardService, useValue: { getMoodboards: () => [] } },
        { provide: TabManagerService, useValue: { layout$: of(null), substituteCurrentTab: jasmine.createSpy() } },
      ],
    });
  });

  it('keeps the moodboard panel transparent under the glass theme', () => {
    const html = document.documentElement;
    const original = html.getAttribute('data-lorekit-glass');
    try {
      html.setAttribute('data-lorekit-glass', '');
      const fixture = TestBed.createComponent(MoodboardListComponent);
      fixture.componentRef.setInput('panelMode', true);
      fixture.nativeElement.classList.add('sidebar-panel-drawer');
      fixture.detectChanges();
      fixture.nativeElement.querySelector('.moodboard-list-layout').classList.add('sidebar-panel-scroll');
      const surface = getComputedStyle(fixture.nativeElement.querySelector('.moodboard-browser-inner'));
      expect(surface.backgroundColor).toBe('rgba(0, 0, 0, 0)');
      expect(surface.backgroundImage).toBe('none');
    } finally {
      if (original === null) html.removeAttribute('data-lorekit-glass');
      else html.setAttribute('data-lorekit-glass', original);
    }
  });

  it('uses the world color for its selected entry and filter', () => {
    const fixture = TestBed.createComponent(WorldListComponent);
    fixture.componentRef.setInput('panelMode', true);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.sidebar-entry').click();
    fixture.componentInstance.selectedWorldFilter = 'a';
    fixture.componentInstance.filterWorlds();
    fixture.detectChanges();
    const entry = fixture.nativeElement.querySelector('.world-listing-card--selected');
    expect(entry.style.getPropertyValue('--world-accent')).toBe('#008866');
    expect(fixture.nativeElement.querySelector('app-combo-box').style.getPropertyValue('--entity-field-outline')).toBe('#008866');
  });
});
