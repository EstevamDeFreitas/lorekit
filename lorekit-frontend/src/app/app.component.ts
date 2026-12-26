import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { RouterOutlet } from '@angular/router';
import { SearchComponent } from './components/search/search.component';
import { BackupButtonComponent } from './components/backup-button/backup-button.component';
import { CloudButtonComponent } from './components/cloud-button/cloud-button.component';
import { DbProvider } from './app.config';
import { ComponentRefreshService } from './services/component-refresh.service';
import { flushPendingComponentSaves } from './utils/pending-save-event';
import { AuthService } from './services/auth.service';
import { WorkspaceRuntimeService } from './services/workspace-runtime.service';
import { EntityHistoryButtonsComponent } from './components/entity-history-buttons/entity-history-buttons.component';
import { TabManagerService } from './services/tab-manager.service';
import { IconButtonComponent } from './components/icon-button/icon-button.component';

declare const window: any;

@Component({
  standalone: true,
  selector: 'app-root',
  imports: [RouterOutlet, SearchComponent, BackupButtonComponent, CloudButtonComponent, EntityHistoryButtonsComponent, IconButtonComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
  host: {
    '(document:keydown)': 'onDocumentKeydown($event)',
  },
})
export class AppComponent implements OnInit, OnDestroy {
  protected readonly dbProvider = inject(DbProvider);
  private readonly router = inject(Router);
  private readonly routeUrl = toSignal(this.router.events.pipe(filter(event => event instanceof NavigationEnd), map(event => event.urlAfterRedirects)), { initialValue: this.router.url });
  protected readonly isStoryRoute = computed(() => this.routeUrl().startsWith('/stories'));
  protected readonly isCartographyRoute = computed(() => this.routeUrl().startsWith('/app/cartography'));
  protected readonly auth = inject(AuthService);
  protected readonly workspace = inject(WorkspaceRuntimeService);
  private readonly componentRefresh = inject(ComponentRefreshService);
  private readonly tabManager = inject(TabManagerService);
  private readonly layout = toSignal(this.tabManager.layout$, { initialValue: this.tabManager.snapshot });
  protected readonly currentLocation = computed(() => {
    const layout = this.layout();
    const pane = layout.panes.find(item => item.id === layout.focusedPaneId);
    return pane?.tabs.find(tab => tab.id === pane.activeTabId)?.title ?? 'Pesquisar no Lorekit';
  });
  private removePrepareToCloseListener?: () => void;
  private isPreparingToClose = false;

  title = 'lorekit-frontend';
  readonly isRefreshing = signal(false);

  ngOnInit(): void {
    const electron = window.electronAPI;
    if (!electron?.onPrepareToClose) {
      return;
    }

    this.removePrepareToCloseListener = electron.onPrepareToClose(() => {
      void this.prepareToClose();
    });
    void electron.rendererReady?.();
  }

  ngOnDestroy(): void {
    this.removePrepareToCloseListener?.();
  }

  onDocumentKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      const search = document.querySelector<HTMLInputElement>('#global-search-input');
      if (search) { event.preventDefault(); search.focus(); }
      return;
    }
    if (event.key !== 'F5') {
      return;
    }

    event.preventDefault();
    void this.refreshComponents();
  }
  async refreshComponents(): Promise<void> {
    if (this.isRefreshing()) {
      return;
    }

    this.isRefreshing.set(true);
    try {
      await this.flushPendingSaves();
      this.componentRefresh.refresh();
    } catch (error) {
      console.error('Falha ao recarregar os componentes.', error);
    } finally {
      this.isRefreshing.set(false);
    }
  }

  protected async recoverFromCloud(): Promise<void> {
    if (this.workspace.recovering() || !this.auth.isAuthenticated()) return;
    const confirmed = window.confirm([
      'Baixar a vers\u00e3o da nuvem e substituir o banco local corrompido?',
      '',
      'O arquivo local atual ser\u00e1 preservado como .bak antes da substitui\u00e7\u00e3o.',
      'As imagens locais n\u00e3o ser\u00e3o apagadas.',
    ].join('\n'));
    if (!confirmed) return;

    try {
      await this.workspace.recoverDesktopFromCloud();
    } catch (error) {
      console.error('Falha ao recuperar o banco pela nuvem.', error);
    }
  }

  private async prepareToClose(): Promise<void> {
    if (this.isPreparingToClose) {
      return;
    }

    this.isPreparingToClose = true;
    try {
      await this.flushPendingSaves();
      window.electronAPI.finishPrepareToClose(true);
    } catch (error) {
      console.error('Falha ao salvar as alterações antes de fechar o aplicativo.', error);
      window.electronAPI.finishPrepareToClose(false);
    } finally {
      this.isPreparingToClose = false;
    }
  }

  private async flushPendingSaves(): Promise<void> {
    await flushPendingComponentSaves();
    await this.dbProvider.flushPendingWrites();
  }
}
