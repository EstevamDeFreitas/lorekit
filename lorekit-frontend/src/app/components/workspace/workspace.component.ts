import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  ElementRef,
  afterEveryRender,
} from '@angular/core';
import { AsyncPipe, NgComponentOutlet } from '@angular/common';
import { CdkDropListGroup } from '@angular/cdk/drag-drop';
import { TabManagerService } from '../../services/tab-manager.service';
import { WorkspacePaneComponent } from './pane/pane.component';
import { PaneResizeHandleComponent } from './resize-handle/resize-handle.component';
import { WorkspaceLayout } from '../../models/workspace.model';
import { WorkspaceTabViewHostService } from '../../services/workspace-tab-view-host.service';

@Component({
  selector: 'app-workspace',
  host: { class: 'block relative h-full overflow-hidden' },
  standalone: true,
  imports: [
    AsyncPipe,
    NgComponentOutlet,
    CdkDropListGroup,
    WorkspacePaneComponent,
    PaneResizeHandleComponent,
  ],
  template: `
    @if (layout$ | async; as layout) {
      <div
        class="flex flex-col md:flex-row h-full overflow-y-auto md:overflow-hidden"
        cdkDropListGroup>
        @for (pane of layout.panes; track pane.id; let i = $index) {
          <!-- Resize handle before pane (skip first) -->
          @if (i > 0) {
            <app-pane-resize-handle
              [leftRatio]="layout.splitRatios[i - 1]"
              [rightRatio]="layout.splitRatios[i]"
              (ratioChange)="onRatioChange(layout, i - 1, $event)"
              (ratioCommit)="onRatioCommit(layout, i - 1, $event)" />
          }
          <app-workspace-pane
            [pane]="pane"
            [tabsInHeader]="tabsInHeader()"
            [flexRatio]="layout.splitRatios[i]"
            [focused]="pane.id === layout.focusedPaneId" />
        }
      </div>
      <!-- Detaching an iframe destroys its browsing context. Keep one connected
           outlet per open map, aligned to its active pane even after a move. -->
      @for (map of mapTabs(layout); track map.id) {
        <div class="absolute invisible overflow-hidden" [attr.data-map-tab]="map.id"
          (mousedown)="tabManager.setFocusedPane(map.paneId)" (focusin)="tabManager.setFocusedPane(map.paneId)">
          <ng-container *ngComponentOutlet="map.resolvedComponent ?? null" />
        </div>
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceComponent {
  readonly tabsInHeader = input(false);
  protected readonly tabManager = inject(TabManagerService);
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private layoutChanged = false;
  private readonly observer = new ResizeObserver(() => this.positionMap());
  private slot?: HTMLElement;
  private readonly tabViewHost = inject(WorkspaceTabViewHostService);
  private readonly destroyRef = inject(DestroyRef);
  layout$ = this.tabManager.layout$;

  constructor() {
    afterEveryRender(() => {
      if (this.layoutChanged) this.positionMap();
      this.layoutChanged = false;
    });
    this.destroyRef.onDestroy(() => this.observer.disconnect());
    const subscription = this.tabManager.layout$.subscribe(layout => {
      this.layoutChanged = true;
      this.tabViewHost.reconcile(layout);
    });
    this.destroyRef.onDestroy(() => subscription.unsubscribe());
  }

  protected mapTabs(layout: WorkspaceLayout) {
    return layout.panes.flatMap(p => p.tabs.filter(t => t.entityType === 'view' && t.entityId === 'cartography'));
  }

  private positionMap(): void {
    const editor = this.host.querySelector<HTMLElement>('[data-map-tab]');
    const slot = this.host.querySelector<HTMLElement>('[data-map-slot]') ?? undefined;
    if (slot !== this.slot) {
      this.observer.disconnect();
      this.slot = slot;
      if (slot) this.observer.observe(slot);
    }
    if (!editor) return;
    if (!slot) {
      editor.style.visibility = 'hidden';
      return;
    }
    const rect = slot.getBoundingClientRect();
    const parent = this.host.getBoundingClientRect();
    Object.assign(editor.style, {
      visibility: 'visible', left: rect.left - parent.left + 'px', top: rect.top - parent.top + 'px',
      width: rect.width + 'px', height: rect.height + 'px',
    });
  }

  onRatioChange(layout: WorkspaceLayout, leftIndex: number, ratios: [number, number]): void {
    // Live update while dragging — update in-memory without persisting yet
    const newRatios = [...layout.splitRatios];
    newRatios[leftIndex] = ratios[0];
    newRatios[leftIndex + 1] = ratios[1];
    this.tabManager.previewPaneRatios(newRatios);
  }

  onRatioCommit(layout: WorkspaceLayout, leftIndex: number, ratios: [number, number]): void {
    const newRatios = [...layout.splitRatios];
    newRatios[leftIndex] = ratios[0];
    newRatios[leftIndex + 1] = ratios[1];
    this.tabManager.commitPaneRatios(newRatios);
  }
}
