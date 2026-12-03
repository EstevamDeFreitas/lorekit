import { afterNextRender, Component, DestroyRef, inject, input, OnDestroy, OnInit, signal, viewChild } from '@angular/core';
import { CdkOverlayOrigin, OverlayModule } from '@angular/cdk/overlay';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { debounceTime, distinctUntilChanged, Subject, Subscription } from 'rxjs';
import { CrudHelper } from '../../database/database.helper';
import { DbProvider } from '../../app.config';
import { schema } from '../../database/schema';
import { Router } from '@angular/router';
import { EntityTransferService } from '../../services/entity-transfer.service';
import { TabManagerService } from '../../services/tab-manager.service';
import { TabEntityType } from '../../models/workspace.model';

type SearchableTabEntityType = Exclude<TabEntityType, 'view'>;
type SearchResult = { id: string; name?: string; title?: string; concept?: string };

const SEARCHABLE_TABLES: Partial<Record<string, SearchableTabEntityType>> = {
  World: 'World',
  Location: 'Location',
  Document: 'Document',
  Species: 'Specie',
  Character: 'Character',
  Culture: 'Culture',
  Organization: 'Organization',
  Object: 'Object',
  Timeline: 'Timeline',
  Moodboard: 'Moodboard',
};

@Component({
  selector: 'app-search',
  imports: [CommonModule, OverlayModule, FormsModule],
  template: `
  <div class="flex flex-row items-center gap-2">
    <div
        cdkOverlayOrigin
        #trigger="cdkOverlayOrigin"
        class="global-search"
      >
      <div class="w-8 h-5 flex flex-row justify-center items-center">
          <i class="fa fa-search "></i>
        </div>
        <input
          id="global-search-input"
          type="text"
          aria-label="Pesquisar no Lorekit"
          (focus)="focused = true"
          (blur)="focused = false"
          [(ngModel)]="searchTerm"
          (ngModelChange)="onSearchInput($event)"
          [placeholder]="focused ? 'Pesquisar no Lorekit...' : locationLabel()"
          class="w-full p-1 bg-transparent border-none outline-none placeholder:text-zinc-300"
        />
        <kbd class="global-search__shortcut">Ctrl K</kbd>
    </div>

    <!-- <button
      type="button"
      class="h-8 px-3 rounded-md bg-zinc-100 text-zinc-900 hover:brightness-90 text-sm"
      title="Importar pacote .lorekit"
      (click)="openImportFilePicker(fileInput)"
    >
      <i class="fa-solid fa-file-import me-1"></i>
      Importar
    </button> -->

    <input #fileInput type="file" accept=".lorekit,application/json" class="hidden" (change)="onImportFileSelected($event)" />
  </div>

  <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="trigger"
      [cdkConnectedOverlayOpen]="isOpen"
      [cdkConnectedOverlayWidth]="overlayWidth()"
      [cdkConnectedOverlayOffsetY]="4"
      (overlayOutsideClick)="isOpen = false"
    >
      <div class="bg-zinc-900 border w-full border-zinc-700 rounded-xl shadow-lg p-2 flex flex-col gap-2 text-sm text-zinc-300">
        @if (searchResultKeys.length === 0){
          <div>
            Nenhum resultado encontrado.
          </div>
        }
        @else {
          @for (key of searchResultKeys; track key) {
            <div class="border-b border-zinc-800 pb-1">
              <div class="font-bold text-white mb-1">{{ key }}
                <span class="text-xs text-zinc-500">({{ searchResults[key].length }} resultado{{ searchResults[key].length > 1 ? 's' : '' }})</span>
              </div>
              <div  class="flex flex-col gap-1 max-h-60 overflow-y-auto scrollbar-dark">
                @for (result of searchResults[key]; track result.id) {
                  <button type="button" (click)="openSearchResult(key, result)" class="w-full min-h-11 p-2 rounded-md text-left hover:bg-zinc-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-zinc-100 cursor-pointer">
                    @if (key === 'Document'){
                      <div>
                        <div class="font-bold">{{ result.title }}</div>
                      </div>
                    }
                    @else {
                      <div>
                        <div class="font-bold">{{ result.name }}</div>
                        <div class="text-xs text-zinc-500 line-clamp-2">{{ result.concept }}</div>
                      </div>
                    }
                  </button>
                }
              </div>
            </div>
          }
        }

      </div>
    </ng-template>

  `,
  styleUrl: './search.component.css',
})
export class SearchComponent implements OnInit, OnDestroy {
  isOpen = false;
  focused = false;
  readonly locationLabel = input('Pesquisar no Lorekit');
  protected readonly overlayWidth = signal<number | 'auto'>('auto');
  private readonly overlayOrigin = viewChild.required(CdkOverlayOrigin);

  searchTerm: string = '';

  private searchSubject = new Subject<string>();
  private searchSubscription?: Subscription;
  private crud : CrudHelper;
  private readonly router = inject(Router);
  private readonly entityTransferService = inject(EntityTransferService);

  currentTables = schema;

  tablesToIgnore = input<string[]>(['Personalization', 'Image', 'Relationship', 'GlobalParameter', 'Link', 'LocationCategory', 'OrganizationType', 'GreatMark', 'EventType', 'Event']);

  searchResults: Record<string, SearchResult[]> = {};
  searchResultKeys: string[] = [];

  constructor(private dbProvider : DbProvider) {
    this.crud = this.dbProvider.getCrudHelper();
    const destroyRef = inject(DestroyRef);

    afterNextRender({
      read: () => {
        const origin = this.overlayOrigin().elementRef.nativeElement;
        const updateWidth = () => this.overlayWidth.set(origin.offsetWidth);
        updateWidth();

        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(updateWidth);
        observer.observe(origin, { box: 'border-box' });
        destroyRef.onDestroy(() => observer.disconnect());
      },
    });
  }

  private readonly tabManager = inject(TabManagerService);

  search(term: string) {
    this.searchResults = {};
    this.searchResultKeys = [];

    if(term.trim() === '') {
      return;
    }

    this.currentTables.forEach((table) => {
      if(this.tablesToIgnore().includes(table.name) || !SEARCHABLE_TABLES[table.name]) {
        return;
      }

      if(table.name === 'Document'){
        this.searchResults[table.name] = this.crud.searchInTable(table.name, term, ['title', 'content']);
      }
      else {
        this.searchResults[table.name] = this.crud.searchInTable(table.name, term, ['name', 'concept']);
      }

    })


    this.searchResultKeys = Object.keys(this.searchResults).filter(key => this.searchResults[key].length > 0);
  }

  ngOnInit(): void {
    this.searchSubscription = this.searchSubject.pipe(
      debounceTime(500),
      distinctUntilChanged()
    ).subscribe(term => {
      this.search(term);
    });
  }

  ngOnDestroy(): void {
    this.searchSubscription?.unsubscribe();
  }

  onSearchInput(term: string) {
    this.isOpen = !!term.trim();
    this.searchSubject.next(term);
  }

  getEditUrl(tableName: string, id: string): string {
    if(tableName === 'Species'){
      return `/app/specie/edit/${id}`;
    }
    if(tableName === 'World'){
      return `/app/world/info/${id}`;
    }
    if(tableName === 'Timeline'){
      return `/app/timeline/edit/${id}`;
    }
    return `/app/${tableName.toLowerCase()}/edit/${id}`;
  }

  openSearchResult(tableName: string, result: SearchResult): void {
    const entityType = SEARCHABLE_TABLES[tableName];
    if (!entityType || !result.id) return;

    const title = tableName === 'Document' ? result.title : result.name;
    this.tabManager.openTab(
      entityType,
      result.id,
      title?.trim() || 'Sem título',
      'fa-solid fa-pen-to-square'
    );

    this.isOpen = false;
    this.searchTerm = '';
    this.searchResults = {};
    this.searchResultKeys = [];
    this.searchSubject.next('');
  }

  openImportFilePicker(fileInput: HTMLInputElement) {
    fileInput.click();
  }

  async onImportFileSelected(event: Event) {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];

    if (!file) {
      return;
    }

    try {
      const root = await this.entityTransferService.importBundleFromFile(file);
      this.router.navigateByUrl(this.getEditUrl(root.table, root.id));
    } catch (error: any) {
      alert(error?.message || 'Falha ao importar o arquivo.');
    } finally {
      inputEl.value = '';
    }
  }
}
