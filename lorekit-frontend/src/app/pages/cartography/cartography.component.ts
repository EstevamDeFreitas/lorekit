import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { ButtonComponent } from '../../components/button/button.component';
import { IconButtonComponent } from '../../components/icon-button/icon-button.component';
import { AppearanceEffectsService } from '../../services/appearance-effects.service';
import { GlobalParameterService } from '../../services/global-parameter.service';
import { TabManagerService } from '../../services/tab-manager.service';
import { WorldStateService } from '../../services/world-state.service';
import { isElectronRuntime } from '../../utils/runtime-platform';

@Component({
  imports: [ButtonComponent, IconButtonComponent],
  styleUrls: ['../../../assets/cartography-palette.css', './cartography.component.css'],
  templateUrl: './cartography.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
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
  readonly world = inject(WorldStateService).getCurrentWorld()?.name;
  readonly light = signal(this.preferences.getParameter('cartographyTheme') === 'light');
  readonly failed = signal(false);
  readonly ready = signal(false);
  readonly name = signal('');
  private readonly origin = isElectronRuntime() ? 'lorekit-map://editor'
    : ['localhost', '127.0.0.1'].includes(location.hostname) ? 'http://127.0.0.1:4402'
    : 'https://mapas.lorekit.online';
  readonly source = inject(DomSanitizer).bypassSecurityTrustResourceUrl(this.origin + '/index.html');
  private readonly theme = computed(() => (this.light() ? 'light' : 'dark') +
    (this.appearance.glassEnabled() ? ' glass' : '') + (this.appearance.noiseEnabled() ? ' noise' : ''));
  private port?: MessagePort;
  private timeout = window.setTimeout(() => this.failed.set(true), 60000);

  constructor() {
    effect(() => {
      const theme = this.theme();
      this.port?.postMessage(theme);
    });
  }

  connect(frame: HTMLIFrameElement): void {
    if (!frame.contentWindow || this.failed()) return;
    this.port?.close();
    const channel = new MessageChannel();
    this.port = channel.port1;
    channel.port1.onmessage = ({ data }) => {
      if (this.port !== channel.port1 || !data || typeof data !== 'object') return;
      if (data.type === 'ready' && typeof data.name === 'string' && data.name.length <= 100) {
        clearTimeout(this.timeout);
        this.name.set(data.name);
        this.ready.set(true);
      } else if (data.type === 'focus') {
        const pane = this.tabs.snapshot.panes.find(p => p.tabs.some(t =>
          t.id === p.activeTabId && t.entityType === 'view' && t.entityId === 'cartography'));
        if (pane && pane.id !== this.tabs.snapshot.focusedPaneId) this.tabs.setFocusedPane(pane.id);
      }
    };
    frame.contentWindow.postMessage('lorekit-map:1', this.origin, [channel.port2]);
    channel.port1.postMessage(this.theme());
  }

  retry(): void {
    this.failed.set(false);
    this.timeout = window.setTimeout(() => this.failed.set(true), 60000);
  }

  toggleTheme(): void {
    this.light.update(value => !value);
    this.preferences.setParameter('cartographyTheme', this.light() ? 'light' : 'dark');
  }

  showPanel(panel: 'layers' | 'options' | 'tools'): void {
    this.port?.postMessage(panel);
  }

  ngOnDestroy(): void {
    clearTimeout(this.timeout);
    this.port?.close();
  }
}
