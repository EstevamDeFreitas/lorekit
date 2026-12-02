import { inject, DestroyRef, ChangeDetectionStrategy, Component, OnInit, signal, Type } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe, NgComponentOutlet } from '@angular/common';
import { TabManagerService } from '../../services/tab-manager.service';
import { NgClass } from '@angular/common';
import { ComponentRefreshService } from '../../services/component-refresh.service';

interface SidebarSectionEntry {
  label: string;
  icon: string;
  loader: () => Promise<Type<any>>;
}

const SIDEBAR_SECTIONS: Record<string, SidebarSectionEntry> = {
  calendars: {
    label: 'Calendários',
    icon: 'fa-solid fa-calendar-days',
    loader: () =>
      import('../../pages/calendars/calendar-list/calendar-list.component').then(
        m => m.CalendarListComponent
      ),
  },
  stories: {
    label: 'Histórias',
    icon: 'fa-solid fa-book-open',
    loader: () =>
      import('../../pages/stories/story-sidebar/story-sidebar.component').then(
        m => m.StorySidebarComponent
      ),
  },
  world: {
    label: 'Mundos',
    icon: 'fa-solid fa-earth',
    loader: () =>
      import('../../pages/world/world-list/world-list.component').then(
        m => m.WorldListComponent
      ),
  },
  location: {
    label: 'Localidades',
    icon: 'fa-solid fa-location-dot',
    loader: () =>
      import('../../pages/locations/location-list/location-list.component').then(
        m => m.LocationListComponent
      ),
  },
  document: {
    label: 'Documentos',
    icon: 'fa-solid fa-file',
    loader: () =>
      import('../../pages/documents/document-list/document-list.component').then(
        m => m.DocumentListComponent
      ),
  },
  timeline: {
    label: 'Linhas do Tempo',
    icon: 'fa-solid fa-timeline',
    loader: () =>
      import('../../pages/timelines/timeline-list/timeline-list.component').then(
        m => m.TimelineListComponent
      ),
  },
  moodboard: {
    label: 'Moodboards',
    icon: 'fa-solid fa-table-cells-large',
    loader: () =>
      import('../../pages/moodboards/moodboard-list/moodboard-list.component').then(
        m => m.MoodboardListComponent
      ),
  },
  specie: {
    label: 'Espécies',
    icon: 'fa-solid fa-paw',
    loader: () =>
      import('../../pages/species/specie-list/specie-list.component').then(
        m => m.SpecieListComponent
      ),
  },
  character: {
    label: 'Personagens',
    icon: 'fa-solid fa-users',
    loader: () =>
      import('../../pages/characters/character-list/character-list.component').then(
        m => m.CharacterListComponent
      ),
  },
  culture: {
    label: 'Culturas',
    icon: 'fa-solid fa-mortar-pestle',
    loader: () =>
      import('../../pages/cultures/culture-list/culture-list.component').then(
        m => m.CultureListComponent
      ),
  },
  organization: {
    label: 'Organizações',
    icon: 'fa-solid fa-building',
    loader: () =>
      import('../../pages/organizations/organization-list/organization-list.component').then(
        m => m.OrganizationListComponent
      ),
  },
  object: {
    label: 'Objetos',
    icon: 'fa-solid fa-cube',
    loader: () =>
      import('../../pages/objects/object-list/object-list.component').then(
        m => m.ObjectListComponent
      ),
  },


  //IRONPAW
  'character-sheet': {
    label: 'Fichas de Personagem',
    icon: 'fa-solid fa-address-card',
    loader: () =>
      import('../../pages/ironpaw/irpw-character-sheet/irpw-character-sheet-list.component').then(
        m => m.IrpwCharacterSheetListComponent
      ),
    },
  vocations: {
    label: 'Vocações',
    icon: 'fa-solid fa-hat-wizard',
    loader: () =>
      import('../../pages/ironpaw/irpw-vocations/irpw-vocations-list.component').then(
        m => m.IrpwVocationsListComponent
      ),
  },
};

@Component({
  selector: 'app-sidebar-panel',
  standalone: true,
  imports: [AsyncPipe, NgComponentOutlet, NgClass],
  templateUrl: './sidebar-panel.component.html',
  styleUrl: './sidebar-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarPanelComponent implements OnInit {
  protected readonly atlasSections = new Set(['world', 'stories', 'character', 'location', 'document', 'calendars', 'timeline', 'moodboard', 'specie', 'culture', 'organization', 'object', 'character-sheet']);
  private readonly destroyRef = inject(DestroyRef);
  tabManager = inject(TabManagerService);
  readonly componentRefresh = inject(ComponentRefreshService);
  layout$ = this.tabManager.layout$;

  resolvedComponent = signal<Type<any> | null>(null);
  currentSectionLabel = signal<string>('');
  currentSectionIcon = signal<string>('');

  private drawerTouchStartX: number | null = null;
  private lastSection = '';

  onDrawerTouchStart(event: TouchEvent): void {
    this.drawerTouchStartX = event.touches[0]?.clientX ?? null;
  }

  onDrawerTouchEnd(event: TouchEvent): void {
    const endX = event.changedTouches[0]?.clientX;
    if (this.drawerTouchStartX !== null && endX !== undefined && endX - this.drawerTouchStartX < -60) {
      this.tabManager.setSidebarVisible(false);
    }
    this.drawerTouchStartX = null;
  }

  ngOnInit(): void {
    this.layout$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(layout => {
      const section = layout.activeSidebarSection;
      if (section !== this.lastSection) {
        this.lastSection = section;
        this.loadSection(section);
      }
    });
  }

  private async loadSection(section: string): Promise<void> {
    const entry = SIDEBAR_SECTIONS[section];
    if (!entry) {
      this.resolvedComponent.set(null);
      return;
    }
    this.currentSectionLabel.set(entry.label);
    this.currentSectionIcon.set(entry.icon);
    const component = await entry.loader();
    this.resolvedComponent.set(component);
  }
}
