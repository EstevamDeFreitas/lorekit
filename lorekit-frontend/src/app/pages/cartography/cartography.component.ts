import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, signal, untracked } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { CdkDrag, CdkDragHandle } from '@angular/cdk/drag-drop';
import { DomSanitizer } from '@angular/platform-browser';
import { ButtonComponent } from '../../components/button/button.component';
import { IconButtonComponent } from '../../components/icon-button/icon-button.component';
import { InputComponent } from '../../components/input/input.component';
import { ComboBoxComponent } from '../../components/combo-box/combo-box.component';
import { ConfirmService } from '../../components/confirm-dialog/confirm-dialog.component';
import { AppearanceEffectsService } from '../../services/appearance-effects.service';
import { GlobalParameterService } from '../../services/global-parameter.service';
import { TabManagerService } from '../../services/tab-manager.service';
import { WorldStateService } from '../../services/world-state.service';
import { CartographyService, ENGINE_VERSION, MapSummary, MAX_MAP_BYTES, MapEntity, MapLink, NewMapEntity, mapEntityTypes, matchesLink, readMapFile } from '../../services/cartography.service';
import { isElectronRuntime } from '../../utils/runtime-platform';
import { PendingSaveEventDetail, pendingSaveEventMatchesTab } from '../../utils/pending-save-event';
import { MapFeature, MapSession } from './map-session';

@Component({
  imports: [ButtonComponent, IconButtonComponent, InputComponent, ComboBoxComponent, DatePipe, DecimalPipe, CdkDrag, CdkDragHandle],
  styleUrls: ['../../../assets/cartography-palette.css', './cartography.component.css'],
  templateUrl: './cartography.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:lorekit:flush-pending-saves)': 'flush($event)',
    '(window:keydown)': 'shortcut($event)',
    '(window:beforeunload)': 'warnUnsaved($event)',
  },
})
export class CartographyComponent implements OnDestroy {
  readonly tools = [
    { key: 'layers', icon: 'fa-solid fa-layer-group', label: 'Camadas' },
    { key: 'tools', icon: 'fa-solid fa-screwdriver-wrench', label: 'Ferramentas' },
    { key: 'options', icon: 'fa-solid fa-sliders', label: 'Configurações do mapa' },
  ] as const;
  private readonly tabs = inject(TabManagerService);
  private readonly preferences = inject(GlobalParameterService);
  private readonly appearance = inject(AppearanceEffectsService);
  private readonly store = inject(CartographyService);
  private readonly unsubscribe = this.store.onWorldChange(() => {
    if (!this.session() && !this.busy()) this.refresh();
  });
  private readonly confirm = inject(ConfirmService);
  private readonly tabId = this.tabs.snapshot.panes.flatMap(p => p.tabs)
    .find(t => t.entityType === 'view' && t.entityId === 'cartography')?.id;
  readonly worlds = signal(this.store.worlds());
  private readonly preferred = inject(WorldStateService).getCurrentWorld()?.id;
  readonly worldId = signal(this.worlds().find(w => w.id === this.preferred)?.id ?? this.worlds()[0]?.id ?? '');
  readonly world = computed(() => this.worlds().find(w => w.id === this.worldId())?.name);
  readonly maps = signal(this.store.list(this.worldId()));
  readonly readOnly = this.store.readOnly;
  readonly version = ENGINE_VERSION;
  readonly light = signal(this.preferences.getParameter('cartographyTheme') === 'light');
  readonly error = signal('');
  readonly ready = signal(false);
  readonly dirty = signal(false);
  readonly busy = signal(false);
  readonly name = signal('');
  readonly draft = signal('');
  readonly form = signal<MapSummary | 'new' | null>(null);
  readonly session = signal<MapSession | null>(null);
  readonly selected = signal<MapFeature | undefined>(undefined);
  readonly query = signal('');
  readonly creating = signal(false);
  readonly entityTypes = mapEntityTypes;
  readonly newType = signal<MapEntity['table']>('Location');
  readonly newName = signal('');
  readonly panel = signal(false);
  readonly linkError = signal('');
  readonly mapId = signal('');
  readonly links = computed(() => this.store.links(this.mapId()));
  readonly results = computed(() => this.store.search(this.worldId(), this.query())
    .filter(entity => !this.related().some(link => link.entity?.table === entity.table && link.entity.id === entity.id)));
  private readonly features = signal<MapFeature[]>([]);
  readonly pending = computed(() => this.links().filter(link =>
    !link.entity || !this.features().some(item => matchesLink(link, item))));
  readonly related = computed(() => {
    const feature = this.selected();
    return feature ? this.links().filter(link => link.entity && matchesLink(link, feature)) : [];
  });
  readonly kinds = { burg: 'Cidade', state: 'Estado', province: 'Província', region: 'Região',
    marker: 'Marcador', religion: 'Religião', culture: 'Cultura', river: 'Rio', route: 'Rota' };
  private current?: MapSummary;
  private incoming?: string;
  private saving?: Promise<void>;
  private changed = 0;
  private timeout?: number;
  private readonly origin = isElectronRuntime() ? 'lorekit-map://editor'
    : ['localhost', '127.0.0.1'].includes(location.hostname) ? 'http://127.0.0.1:4402'
    : 'https://mapas.lorekit.online';
  readonly source = inject(DomSanitizer).bypassSecurityTrustResourceUrl(this.origin + '/index.html');
  private readonly theme = computed(() => (this.light() ? 'light' : 'dark') +
    (this.appearance.glassEnabled() ? ' glass' : '') + (this.appearance.noiseEnabled() ? ' noise' : ''));

  constructor() {
    effect(() => {
      const link = this.store.destination();
      if (!link || this.busy()) return;
      untracked(() => {
        this.store.destination.set(null);
        void this.goToLink(link);
      });
    });
    effect(() => {
      if (this.ready()) this.control(editor => editor.applyTheme(this.theme()));
    });
  }

  private async goToLink(link: MapLink) {
    if (this.session() && this.current?.id !== link.mapId) {
      await this.back();
      if (this.session()) return;
    }
    if (!this.session()) {
      this.refresh(link.worldId);
      const map = this.maps().find(item => item.id === link.mapId);
      if (!map) { this.error.set('Mapa indisponível.'); return; }
      await this.open(map);
      if (this.session()) this.store.destination.set(link);
      return;
    }
    this.panel.set(true);
    const target = this.features().find(item => matchesLink(link, item));
    if (!target || !this.links().some(item => item.id === link.id && item.entity)) {
      this.selected.set(undefined);
      this.linkError.set('O vínculo precisa de revisão. Nenhum elemento foi selecionado.');
      return;
    }
    this.locate(target);
  }

  openEntity(entity: MapEntity) {
    void this.tabs.openTab(entity.table === 'Species' ? 'Specie' : entity.table,
      entity.id, entity.label, 'fa-solid fa-pen-to-square');
  }

  startCreation(feature: MapFeature) {
    this.linkError.set('');
    this.newName.set(feature.name.slice(0, 150));
    this.newType.set(feature.ref.kind === 'culture' ? 'Culture' :
      feature.ref.kind === 'state' || feature.ref.kind === 'religion' ? 'Organization' : 'Location');
    this.creating.set(true);
  }

  async bind(entity: MapEntity | NewMapEntity) {
    const selected = this.selected();
    const session = this.session();
    if (!session || !selected || !this.current || this.busy() || this.readOnly()) return;
    this.linkError.set('');
    try {
      // A pre-Milestone-5 map needs its new IDs committed before the relationship.
      await this.persist();
      if (session !== this.session() || !this.current) return;
      this.busy.set(true);
      const features = await session.getFeatures();
      const target = features.find(f => f.ref.kind === selected.ref.kind && f.ref.stableId === selected.ref.stableId);
      if (!target || this.dirty() || this.selected()?.ref.stableId !== selected.ref.stableId) {
        throw Error('O elemento mudou. Selecione-o novamente.');
      }
      await this.store.link(this.current, target, entity);
      this.features.set(features);
      this.creating.set(false);
      this.query.set('');
    } catch (error) {
      this.linkError.set(error instanceof Error ? error.message : 'Falha ao vincular.');
    } finally {
      if (session === this.session()) this.busy.set(false);
    }
  }

  async unlink(link: MapLink) {
    const map = this.current;
    if (!map || this.busy() || this.readOnly() ||
        !await this.confirm.ask('Remover o vínculo de “' + link.featureName + '”? A entidade será preservada.')) return;
    if (map !== this.current) return;
    this.busy.set(true);
    try {
      await this.store.unlink(map, link.id);
      this.linkError.set('');
    } catch { this.linkError.set('Não foi possível remover o vínculo.'); }
    finally { this.busy.set(false); }
  }

  private control(run: (editor: MapSession) => Promise<void>) {
    const editor = this.session();
    if (editor) run(editor).catch(error => {
      if (editor === this.session()) this.report(error);
    });
  }

  openPanel(panel: typeof this.tools[number]['key']) {
    this.control(editor => editor.openPanel(panel));
  }

  locate(feature: MapFeature) {
    this.control(editor => editor.selectFeature(feature.ref));
  }

  refresh(value = this.worldId()): void {
    this.worlds.set(this.store.worlds());
    this.worldId.set(this.worlds().find(w => w.id === value)?.id ?? this.worlds()[0]?.id ?? '');
    this.maps.set(this.store.list(this.worldId()));
    this.form.set(null);
    this.error.set('');
  }

  editName(map?: MapSummary) {
    this.form.set(map ?? 'new');
    this.draft.set(map?.name ?? '');
    this.error.set('');
  }

  async submitName() {
    const form = this.form();
    const name = this.draft().trim();
    if (!form || !name || this.busy()) return;
    if (form === 'new') this.start(name);
    else await this.change(form, name);
  }

  async change(map: MapSummary, name: string | null) {
    if (this.busy() || this.readOnly()) return;
    if (name === null && !await this.confirm.ask('Excluir o mapa “' + map.name + '” deste mundo?')) return;
    this.busy.set(true);
    try {
      await this.store.change(map, name);
      this.refresh();
    } catch (error) { this.report(error); }
    finally { this.busy.set(false); }
  }

  async open(map: MapSummary) {
    if (this.busy()) return;
    this.busy.set(true);
    try { this.start(map.name, await this.store.load(map), map); }
    catch (error) { this.report(error); this.busy.set(false); }
  }

  async importFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.busy() || this.readOnly()) return;
    this.busy.set(true);
    try {
      if (!/\.map$/i.test(file.name) || file.size > MAX_MAP_BYTES) throw Error('Selecione um arquivo .map de até 32 MB.');
      const content = await readMapFile(file);
      this.start(file.name.slice(0, -4).trim().slice(0, 100) || 'Mapa importado', content);
    } catch (error) { this.report(error); this.busy.set(false); }
  }

  private start(name: string, content?: string, map?: MapSummary) {
    this.form.set(null);
    this.name.set(name);
    this.current = map;
    this.incoming = content;
    this.busy.set(true);
    this.error.set('');
    this.session.set(new MapSession((event, feature) => {
      if (event === 'feature.selected') {
        this.creating.set(false);
        this.selected.set(feature);
        this.query.set('');
        this.linkError.set('');
        this.panel.set(!!feature);
      }
      if (event === 'map.regenerated') {
        this.features.set([]);
        this.panel.set(this.links().length > 0);
      }
      if (feature && event !== 'feature.selected' && this.links().some(link => matchesLink(link, feature))) {
        this.features.update(items => {
          const rest = items.filter(item => item.ref.stableId !== feature.ref.stableId || item.ref.kind !== feature.ref.kind);
          return event === 'feature.deleted' ? rest : [...rest, feature];
        });
      }
      const ref = this.selected()?.ref;
      if (feature && ref?.kind === feature.ref.kind && ref.stableId === feature.ref.stableId) {
        if (event === 'feature.updated') this.selected.set(feature);
        if (event === 'feature.deleted') this.selected.set(undefined);
      }
      if (event === 'focus') {
        const pane = this.tabs.snapshot.panes.find(p => p.activeTabId === this.tabId);
        if (pane && pane.id !== this.tabs.snapshot.focusedPaneId) this.tabs.setFocusedPane(pane.id);
      }
      if (event === 'changed' && this.ready()) {
        this.changed++;
        this.setDirty(true);
      }
      if (event === 'save') this.save();
    }));
    this.timeout = window.setTimeout(() => this.abort('Não foi possível carregar o editor. Verifique a conexão e tente novamente.'), 60000);
  }

  async connect(frame: HTMLIFrameElement) {
    // Chromium can fire load for about:blank before Angular binds src.
    if (!frame.src || frame.contentDocument?.URL === 'about:blank') return;
    const session = this.session();
    if (!session) return;
    clearTimeout(this.timeout);
    try {
      await session.connect(frame, this.origin, this.theme());
      await session.initialize(this.name(), this.incoming);
      if (this.current) {
        this.mapId.set(this.current.id);
        if (this.links().length) {
          this.features.set(await session.getFeatures());
          this.panel.set(this.pending().length > 0);
        }
      }
      if (session !== this.session()) return;
      this.incoming = undefined;
      this.ready.set(true);
      this.busy.set(false);
      if (!this.current) {
        this.setDirty(true);
        this.save();
      }
    } catch (error) {
      if (session === this.session()) this.abort(error instanceof Error ? error.message : 'Falha ao abrir o mapa.');
    }
  }

  private setDirty(value: boolean) {
    if (this.dirty() === value) return;
    this.dirty.set(value);
    if (this.tabId) this.tabs.markDirty(this.tabId, value);
  }

  private persist(): Promise<void> {
    if (this.saving) return this.saving;
    const session = this.session();
    if (!session || !this.ready()) return Promise.resolve();
    const change = this.changed;
    this.busy.set(true);
    this.error.set('');
    this.saving = session.serialize().then(async content => {
      const map = await this.store.save(this.worldId(), this.name(), content, this.current);
      if (this.session() !== session) return;
      this.current = map;
      this.mapId.set(map.id);
      if (change === this.changed) this.setDirty(false);
    }).catch(error => {
      this.setDirty(true);
      this.report(error);
      throw error;
    }).finally(() => {
      this.saving = undefined;
      this.busy.set(false);
    });
    return this.saving;
  }

  save() { void this.persist().catch(() => undefined); }

  warnUnsaved(event: BeforeUnloadEvent) {
    if (!isElectronRuntime() && (this.dirty() || this.saving)) {
      event.preventDefault();
      event.returnValue = true;
    }
  }

  flush(event: Event) {
    const detail = (event as CustomEvent<PendingSaveEventDetail>).detail;
    if (detail && pendingSaveEventMatchesTab(detail, this.tabId) && (this.dirty() || this.saving)) {
      detail.flushes.push(this.persist());
    }
  }

  shortcut(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && this.ready() &&
        this.tabs.snapshot.panes.some(p => p.activeTabId === this.tabId && p.id === this.tabs.snapshot.focusedPaneId)) {
      event.preventDefault();
      this.save();
    }
  }

  async back() {
    if (this.saving) return;
    if (this.dirty()) {
      try { await this.persist(); } catch { return; }
      if (this.dirty()) return;
    }
    this.abort('');
  }

  async discard() {
    if (!this.saving && await this.confirm.ask('Descartar alterações não salvas e voltar à lista?')) this.abort('');
  }

  private abort(message: string) {
    this.end();
    this.ready.set(false);
    this.setDirty(false);
    this.busy.set(false);
    this.refresh();
    this.error.set(message);
  }

  private end() {
    this.creating.set(false);
    this.mapId.set('');
    this.features.set([]);
    this.panel.set(false);
    this.linkError.set('');
    this.query.set('');
    this.selected.set(undefined);
    clearTimeout(this.timeout);
    this.session()?.close();
    this.session.set(null);
    this.incoming = undefined;
    this.current = undefined;
  }

  private report(error: unknown) {
    this.error.set(error instanceof Error ? error.message : 'Não foi possível concluir a operação.');
  }

  toggleTheme() {
    this.light.update(value => !value);
    this.preferences.setParameter('cartographyTheme', this.light() ? 'light' : 'dark');
  }

  ngOnDestroy() {
    this.unsubscribe();
    this.end();
  }
}
