import { EntityAtlasBackgroundComponent } from '../../../components/entity-atlas-background/entity-atlas-background.component';
import { getPersonalizationValue } from '../../../models/personalization.model';
import { EntityHistoryContextDirective } from '../../../directives/entity-history-context.directive';
import { HistoryFieldDirective } from '../../../directives/history-field.directive';
import { HistoryAddress } from '../../../models/entity-history.model';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  Renderer2,
  ViewChild,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { ComboBoxComponent } from '../../../components/combo-box/combo-box.component';
import {
  Moodboard,
  MoodboardItem,
  MoodboardAnchorSide,
  MoodboardItemConfig,
  MoodboardLineAnchor,
  MoodboardPoint,
  MoodboardShapeType,
  MoodboardTextAlign,
  MoodboardTextSize,
  MoodboardVerticalAlign,
} from '../../../models/moodboard.model';
import { buildImageUrl } from '../../../models/image.model';
import { Document } from '../../../models/document.model';
import { EditorComponent } from '../../../components/editor/editor.component';
import { LorekitDocumentCodec } from '../../../components/editor/lorekit-document.codec';
import { MOODBOARD_ACCENT_PALETTE, MOODBOARD_FILL_PALETTE } from '../../../theme/moodboard-color-palette';
import { DocumentService } from '../../../services/document.service';
import { ImageService } from '../../../services/image.service';
import {
  MoodboardEntitySearchResult,
  MoodboardService,
} from '../../../services/moodboard.service';
import { TabManagerService } from '../../../services/tab-manager.service';
import { WorldStateService } from '../../../services/world-state.service';
import { WORKSPACE_TAB_CONTEXT, WorkspaceTabContext } from '../../../models/workspace-tab-context';
import {
  DISCARD_PENDING_SAVES_EVENT,
  FLUSH_PENDING_SAVES_EVENT,
  PendingSaveEventDetail,
  pendingSaveEventMatchesTab,
} from '../../../utils/pending-save-event';

type MoodboardTool = 'select' | 'text' | 'draw' | MoodboardShapeType;
type DragMode = 'none' | 'pan' | 'item' | 'resize' | 'rotate' | 'pendingCreate' | 'create' | 'endpoint' | 'waypoint' | 'draw' | 'marquee' | 'groupResize' | 'groupRotate';
type ResizeHandle = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';
type LineEndpoint = 'start' | 'end';

type MoodboardCanvasItem = {
  item: MoodboardItem;
  config: MoodboardItemConfig;
  entity: MoodboardEntitySearchResult | null;
  document: Document | null;
  documentBlocks: DocumentPreviewBlock[];
};

type DocumentPreviewBlock = {
  type: string;
  text: string;
  level?: number;
  rows?: string[][];
};

type CanvasPoint = {
  x: number;
  y: number;
};

type CanvasRect = CanvasPoint & {
  width: number;
  height: number;
};

type GroupTransformItem = {
  id: string;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  config: MoodboardItemConfig;
};

type DrawingGeometry = {
  left: number;
  top: number;
  width: number;
  height: number;
  path: string;
  viewBox: string;
};

type DrawingPreview = DrawingGeometry & {
  stroke: string;
  strokeWidth: number;
};

type DragState = {
  mode: DragMode;
  itemId: string;
  startClientX: number;
  startClientY: number;
  startCanvasX: number;
  startCanvasY: number;
  startPanX: number;
  startPanY: number;
  startItemX: number;
  startItemY: number;
  startWidth: number;
  startHeight: number;
  startRotation: number;
  resizeHandle: ResizeHandle | '';
  endpoint: LineEndpoint | '';
  waypointIndex: number;
  createTool: MoodboardTool | '';
  centerX: number;
  centerY: number;
  moved: boolean;
};

const CANVAS_WIDTH = 5000;
const CANVAS_HEIGHT = 5000;
const DEFAULT_SHAPE_FILL = '#ffffff';
const DEFAULT_SHAPE_STROKE = '#3f3f46';
const MIN_ITEM_SIZE = 24;
const DEFAULT_TEXT_WIDTH = 220;
const DEFAULT_TEXT_HEIGHT = 92;
const DEFAULT_TEXT_SIZE: MoodboardTextSize = 'medium';
const LINE_SNAP_DISTANCE = 26;
const DEFAULT_SHAPE_WIDTH = 180;
const DEFAULT_SHAPE_HEIGHT = 120;
const DEFAULT_LINE_WIDTH = 220;
const DEFAULT_LINE_HEIGHT = 40;
const CREATE_DRAG_THRESHOLD = 4;
const DEFAULT_DRAWING_STROKE_WIDTH = 3;
const DRAWING_PADDING = 8;
const DRAWING_POINT_DISTANCE = 1.5;

@Component({
  selector: 'app-moodboard-edit',
  imports: [EntityAtlasBackgroundComponent, EntityHistoryContextDirective, HistoryFieldDirective, FormsModule, ComboBoxComponent, EditorComponent],
  templateUrl: './moodboard-edit.component.html',
  styleUrl: './moodboard-edit.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MoodboardEditComponent implements OnInit, OnDestroy {
  restoreMoodboardHistory({ address, value }: { address: HistoryAddress; value: string }): void {
    const target = address.field.target;
    if (target?.table !== 'MoodboardItem') { this.moodboard.update(board => ({ ...board })); return; }
    this.items.update(items => items.map(view => {
      if (view.item.id !== target.id) return view;
      const config = { ...view.config, text: value };
      return { ...view, config, item: { ...view.item, configJson: JSON.stringify(config) } };
    }));
  }
  @ViewChild('stage') private stage?: ElementRef<HTMLDivElement>;
  @ViewChild('imageInput') private imageInput?: ElementRef<HTMLInputElement>;

  private readonly route = inject(ActivatedRoute);
  private readonly moodboardService = inject(MoodboardService);
  private readonly imageService = inject(ImageService);
  private readonly documentService = inject(DocumentService);
  private readonly worldStateService = inject(WorldStateService);
  private readonly tabManager = inject(TabManagerService);
  private readonly renderer = inject(Renderer2);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly tabContext = inject(WORKSPACE_TAB_CONTEXT, { optional: true });
  private unregisterTabLifecycle?: () => void;

  moodboardIdInput = input<string | null>(null);

  readonly canvasWidth = CANVAS_WIDTH;
  readonly canvasHeight = CANVAS_HEIGHT;
  readonly buildImageUrl = buildImageUrl;

  readonly moodboard = signal<Moodboard>(new Moodboard());
  readonly items = signal<MoodboardCanvasItem[]>([]);
  readonly selectedItemId = signal('');
  readonly selectedItemIds = signal<readonly string[]>([]);
  readonly editingItemId = signal('');
  protected readonly atlasColor = computed(() => {
    const world = this.moodboard().ParentWorld;
    return world ? getPersonalizationValue(world, 'color') || undefined : undefined;
  });

  readonly activeTool = signal<MoodboardTool>('select');
  readonly zoom = signal(0.85);
  readonly panX = signal(-450);
  readonly panY = signal(-350);
  readonly fillColor = signal(DEFAULT_SHAPE_FILL);
  readonly strokeColor = signal(DEFAULT_SHAPE_STROKE);
  readonly isSpacePressed = signal(false);
  readonly entitySearchTerm = signal('');
  readonly entityTableFilter = signal('');
  readonly entityResults = signal<MoodboardEntitySearchResult[]>([]);
  readonly drawingPreview = signal<DrawingPreview | null>(null);
  readonly selectionMarquee = signal<CanvasRect | null>(null);

  readonly fillPalette = MOODBOARD_FILL_PALETTE;
  readonly accentPalette = MOODBOARD_ACCENT_PALETTE;
  readonly textSizeOptions: ReadonlyArray<{ value: MoodboardTextSize; label: string }> = [
    { value: 'small', label: '0.5×' },
    { value: 'medium', label: '1×' },
    { value: 'large', label: '2×' },
    { value: 'xlarge', label: '4×' },
  ];
  readonly tableOptions = [
    { value: '', label: 'Todos' },
    { value: 'World', label: 'Mundos' },
    { value: 'Character', label: 'Personagens' },
    { value: 'Location', label: 'Localidades' },
    { value: 'Organization', label: 'Organizações' },
    { value: 'Species', label: 'Espécies' },
    { value: 'Culture', label: 'Culturas' },
    { value: 'Document', label: 'Documentos' },
    { value: 'Object', label: 'Objetos' },
  ];

  readonly sortedItems = computed(() =>
    [...this.items()].sort((a, b) => (a.item.index ?? 0) - (b.item.index ?? 0))
  );

  readonly selectedItem = computed(() => {
    if (this.selectedItemIds().length !== 1) {
      return null;
    }

    return this.items().find(view => view.item.id === this.selectedItemId()) || null;
  });

  readonly selectionReferenceItem = computed(() =>
    this.items().find(view => view.item.id === this.selectedItemId()) || null
  );

  readonly groupSelectionBounds = computed(() => {
    const selectedIds = new Set(this.selectedItemIds());
    if (selectedIds.size < 2) {
      return null;
    }

    const bounds = this.items()
      .filter(view => selectedIds.has(view.item.id))
      .map(view => this.itemBounds(view));

    if (bounds.length < 2) {
      return null;
    }

    const left = Math.min(...bounds.map(rect => rect.x));
    const top = Math.min(...bounds.map(rect => rect.y));
    const right = Math.max(...bounds.map(rect => rect.x + rect.width));
    const bottom = Math.max(...bounds.map(rect => rect.y + rect.height));

    return { x: left, y: top, width: right - left, height: bottom - top };
  });

  readonly canvasTransform = computed(() =>
    `translate(${this.panX()}px, ${this.panY()}px) scale(${this.zoom()})`
  );

  private worldId: string | null = null;
  private dragState: DragState = this.emptyDragState();
  private saveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private drawingPoints: CanvasPoint[] = [];
  private marqueeBaseSelection: readonly string[] = [];
  private draggedItemIds: readonly string[] = [];
  private dragItemStartPositions = new Map<string, CanvasPoint>();
  private groupTransformStartBounds: CanvasRect | null = null;
  private groupTransformItems = new Map<string, GroupTransformItem>();
  private groupRotationStartAngle = 0;
  private canvasPinchStartDistance = 0;
  private canvasPinchStartZoom = 1;
  private itemTouchTransform: { itemId: string; distance: number; angle: number; width: number; height: number; rotation: number } | null = null;
  private removeMouseMove?: () => void;
  private removeMouseUp?: () => void;
  private removeTouchMove?: () => void;
  private removeTouchEnd?: () => void;
  private removeKeyDown?: () => void;
  private removePendingSaveListener?: () => void;
  private removeDiscardPendingSaveListener?: () => void;
  private removeKeyUp?: () => void;
  private removeCopy?: () => void;
  private removePaste?: () => void;
  private pasteOffset = 0;
  private moodboardNameDirty = false;
  private discardPendingSaveOnDestroy = false;

  readonly moodboardId = computed(() => {
    const inputId = this.moodboardIdInput();
    if (inputId) {
      return inputId;
    }

    return this.route.snapshot.paramMap.get('moodboardId') || '';
  });

  constructor() {
    effect(() => {
      const id = this.moodboardId();
      if (id) {
        this.loadMoodboard(id);
      }
    });
  }

  ngOnInit(): void {
    this.worldId = this.worldStateService.getCurrentWorld()?.id || null;
    this.refreshEntities();

    this.removePendingSaveListener = this.renderer.listen('window', FLUSH_PENDING_SAVES_EVENT, (event: Event) => this.onFlushPendingSaves(event));
    this.removeDiscardPendingSaveListener = this.renderer.listen('window', DISCARD_PENDING_SAVES_EVENT, (event: Event) => this.onDiscardPendingSaves(event));
    this.unregisterTabLifecycle = this.tabContext?.onActiveChange(active => {
      if (active) {
        this.installInteractionListeners();
        this.cdr.markForCheck();
        requestAnimationFrame(() => {
          if (this.tabContext?.active()) this.cdr.markForCheck();
        });
      } else {
        if (!this.discardPendingSaveOnDestroy && this.dragState.mode !== 'none') {
          this.onWindowMouseUp();
        } else {
          this.dragState = this.emptyDragState();
        }
        this.removeInteractionListeners();
      }
    });
    if (!this.tabContext) this.installInteractionListeners();
  }

  ngOnDestroy(): void {
    if (!this.discardPendingSaveOnDestroy) this.flushPendingSaves();
    this.unregisterTabLifecycle?.();
    this.removeInteractionListeners();
    this.removePendingSaveListener?.();
    this.removeDiscardPendingSaveListener?.();
  }

  private installInteractionListeners(): void {
    if (this.removeMouseMove) return;
    const focused = () => !this.tabContext || this.tabContext.focused();
    this.removeMouseMove = this.renderer.listen('window', 'mousemove', (event: MouseEvent) => {
      if (focused()) this.onWindowMouseMove(event);
    });
    this.removeMouseUp = this.renderer.listen('window', 'mouseup', () => {
      if (focused()) this.onWindowMouseUp();
    });
    this.removeTouchMove = this.renderer.listen('window', 'touchmove', (event: TouchEvent) => {
      if (focused()) this.onWindowTouchMove(event);
    });
    this.removeTouchEnd = this.renderer.listen('window', 'touchend', () => {
      if (focused()) this.onWindowTouchEnd();
    });
    this.removeKeyDown = this.renderer.listen('window', 'keydown', (event: KeyboardEvent) => {
      if (focused()) this.onWindowKeyDown(event);
    });
    this.removeKeyUp = this.renderer.listen('window', 'keyup', (event: KeyboardEvent) => {
      if (focused()) this.onWindowKeyUp(event);
    });
    this.removeCopy = this.renderer.listen('window', 'copy', (event: ClipboardEvent) => {
      if (focused()) this.onWindowCopy(event);
    });
    this.removePaste = this.renderer.listen('window', 'paste', (event: ClipboardEvent) => {
      if (focused()) this.onWindowPaste(event);
    });
  }

  private removeInteractionListeners(): void {
    this.removeMouseMove?.();
    this.removeMouseMove = undefined;
    this.removeMouseUp?.();
    this.removeMouseUp = undefined;
    this.removeTouchMove?.();
    this.removeTouchMove = undefined;
    this.removeTouchEnd?.();
    this.removeTouchEnd = undefined;
    this.removeKeyDown?.();
    this.removeKeyDown = undefined;
    this.removeKeyUp?.();
    this.removeKeyUp = undefined;
    this.removeCopy?.();
    this.removeCopy = undefined;
    this.removePaste?.();
    this.removePaste = undefined;
    this.isSpacePressed.set(false);
  }

  private onFlushPendingSaves(event: Event): void {
    const detail = (event as CustomEvent<PendingSaveEventDetail>).detail;
    if (!pendingSaveEventMatchesTab(detail, this.tabContext?.tabId)) return;
    if (!detail) {
      this.flushPendingSaves();
      return;
    }
    detail.flushes.push(Promise.resolve().then(() => this.flushPendingSaves()));
  }

  private onDiscardPendingSaves(event: Event): void {
    const detail = (event as CustomEvent<PendingSaveEventDetail>).detail;
    if (pendingSaveEventMatchesTab(detail, this.tabContext?.tabId)) this.discardPendingSaves();
  }

  setTool(tool: MoodboardTool): void {
    this.activeTool.set(tool);

    if (tool === 'draw') {
      this.clearSelection();
      this.editingItemId.set('');
    }
  }

  setFillColor(color: string): void {
    this.fillColor.set(color);
    this.updateSelectedItemConfigs(config => ({ ...config, fill: color }));
  }

  setDrawingColor(color: string): void {
    this.strokeColor.set(color);
  }

  setStrokeColor(color: string): void {
    this.strokeColor.set(color);
    this.updateSelectedItemConfigs(config => ({ ...config, stroke: color }));
  }

  clearFillColor(): void {
    this.updateSelectedItemConfigs(config => ({ ...config, fill: 'transparent' }));
  }

  isTransparentFill(view: MoodboardCanvasItem | null): boolean {
    return view?.config.fill === 'transparent';
  }

  setTextAlign(align: MoodboardTextAlign): void {
    this.updateSelectedItemConfigs(config => ({ ...config, textAlign: align }));
  }

  setVerticalAlign(align: MoodboardVerticalAlign): void {
    this.updateSelectedItemConfigs(config => ({ ...config, verticalAlign: align }));
  }

  setTextSize(textSize: MoodboardTextSize): void {
    this.updateSelectedItemConfigs(config => ({ ...config, textSize }));
  }

  private updateSelectedItemConfigs(updater: (config: MoodboardItemConfig) => MoodboardItemConfig): void {
    const selectedIds = new Set(this.selectedItemIds());
    if (!selectedIds.size) {
      return;
    }

    this.items.update(items => items.map(view => {
      if (!selectedIds.has(view.item.id)) {
        return view;
      }

      const config = updater(view.config);
      return {
        ...view,
        config,
        item: { ...view.item, configJson: JSON.stringify(config) },
      };
    }));

    selectedIds.forEach(id => this.scheduleSave(id));
    this.cdr.markForCheck();
  }

  private selectItem(view: MoodboardCanvasItem): void {
    this.setSelectedItems([view.item.id], view.item.id);
  }

  isItemSelected(id: string): boolean {
    return this.selectedItemIds().includes(id);
  }

  private setSelectedItems(ids: readonly string[], primaryId = ''): void {
    const availableIds = new Set(this.items().map(view => view.item.id));
    const validIds = [...new Set(ids)].filter(id => availableIds.has(id));
    const resolvedPrimaryId = validIds.includes(primaryId) ? primaryId : (validIds[0] || '');

    this.selectedItemIds.set(validIds);
    this.selectedItemId.set(resolvedPrimaryId);

    const primary = this.items().find(view => view.item.id === resolvedPrimaryId);
    if (primary) {
      this.fillColor.set(primary.config.fill === 'transparent' ? DEFAULT_SHAPE_FILL : (primary.config.fill || DEFAULT_SHAPE_FILL));
      this.strokeColor.set(primary.config.stroke || DEFAULT_SHAPE_STROKE);
    }

    this.cdr.markForCheck();
  }

  private clearSelection(): void {
    this.selectedItemIds.set([]);
    this.selectedItemId.set('');
    this.selectionMarquee.set(null);
  }

  updateMoodboardName(name: string): void {
    this.moodboard.update(current => ({ ...current, name }));
    this.moodboardNameDirty = true;
  }

  saveMoodboardName(): void {
    const current = this.moodboard();
    if (!this.moodboardNameDirty || !current.id || !current.name?.trim()) {
      return;
    }

    const saved = this.moodboardService.saveMoodboard(current, this.worldId);
    this.moodboard.set(saved);
    this.moodboardNameDirty = false;
  }

  onCanvasTouchStart(event: TouchEvent): void {
    if (event.touches.length === 2) {
      event.preventDefault();
      this.startCanvasPinch(event);
      return;
    }

    const mouseEvent = this.touchToMouseEvent(event, 'mousedown');
    if (!mouseEvent) return;

    event.preventDefault();
    this.startPanDrag(mouseEvent);
  }

  onItemTouchStart(event: TouchEvent, view: MoodboardCanvasItem): void {
    event.preventDefault();
    event.stopPropagation();

    if (event.touches.length === 2) {
      this.selectItem(view);
      this.startItemTouchTransform(event, view);
      return;
    }

    const mouseEvent = this.touchToMouseEvent(event, 'mousedown');
    if (!mouseEvent) return;

    this.onItemMouseDown(mouseEvent, view);
  }

  private startCanvasPinch(event: TouchEvent): void {
    this.canvasPinchStartDistance = this.touchDistance(event);
    this.canvasPinchStartZoom = this.zoom();
    this.itemTouchTransform = null;
  }

  private startItemTouchTransform(event: TouchEvent, view: MoodboardCanvasItem): void {
    this.itemTouchTransform = {
      itemId: view.item.id,
      distance: this.touchDistance(event),
      angle: this.touchAngle(event),
      width: this.itemWidth(view),
      height: this.itemHeight(view),
      rotation: view.config.rotation ?? 0,
    };
    this.canvasPinchStartDistance = 0;
  }
  onCanvasMouseDown(event: MouseEvent): void {
    if (this.isPanGesture(event)) {
      this.startPanDrag(event);
      return;
    }

    if (event.button !== 0) {
      return;
    }

    const point = this.clientToCanvasPoint(event.clientX, event.clientY);
    const tool = this.activeTool();

    if (tool === 'draw') {
      this.startDrawing(point, event);
      return;
    }

    if (tool === 'text') {
      this.startCreateItem(tool, point, event);
      return;
    }

    if (tool === 'rectangle' || tool === 'circle' || tool === 'line' || tool === 'arrow') {
      this.startCreateItem(tool, point, event);
      return;
    }

    if (tool === 'select') {
      event.preventDefault();
      this.editingItemId.set('');
      this.startMarqueeSelection(point, event);
      return;
    }

    this.clearSelection();
    this.editingItemId.set('');
  }

  private startMarqueeSelection(point: CanvasPoint, event: MouseEvent): void {
    const additiveSelection = event.shiftKey || event.ctrlKey || event.metaKey;
    this.marqueeBaseSelection = additiveSelection ? this.selectedItemIds() : [];
    this.setSelectedItems(this.marqueeBaseSelection);
    this.selectionMarquee.set({ x: point.x, y: point.y, width: 0, height: 0 });
    this.dragState = {
      ...this.emptyDragState(),
      mode: 'marquee',
      startClientX: event.clientX,
      startClientY: event.clientY,
      startCanvasX: point.x,
      startCanvasY: point.y,
    };
  }

  private updateMarqueeSelection(point: CanvasPoint): void {
    const left = Math.min(this.dragState.startCanvasX, point.x);
    const top = Math.min(this.dragState.startCanvasY, point.y);
    const rect = {
      x: left,
      y: top,
      width: Math.abs(point.x - this.dragState.startCanvasX),
      height: Math.abs(point.y - this.dragState.startCanvasY),
    };

    this.selectionMarquee.set(rect);
    const selectedIds = new Set(this.marqueeBaseSelection);

    for (const view of this.items()) {
      if (this.rectsIntersect(rect, this.itemBounds(view))) {
        selectedIds.add(view.item.id);
      }
    }

    this.setSelectedItems([...selectedIds]);
  }

  onCanvasDoubleClick(event: MouseEvent): void {
    if (this.activeTool() === 'draw') {
      event.preventDefault();
      return;
    }

    const point = this.clientToCanvasPoint(event.clientX, event.clientY);
    this.createTextItem(point.x, point.y, true);
  }

  onItemMouseDown(event: MouseEvent, view: MoodboardCanvasItem): void {
    event.preventDefault();
    event.stopPropagation();

    if (this.isPanGesture(event)) {
      this.startPanDrag(event);
      return;
    }

    if (event.button !== 0) {
      return;
    }

    if (this.activeTool() === 'draw') {
      const point = this.clientToCanvasPoint(event.clientX, event.clientY);
      this.startDrawing(point, event);
      return;
    }

    const additiveSelection = event.shiftKey || event.ctrlKey || event.metaKey;
    const wasSelected = this.isItemSelected(view.item.id);

    if (additiveSelection) {
      const nextIds = wasSelected
        ? this.selectedItemIds().filter(id => id !== view.item.id)
        : [...this.selectedItemIds(), view.item.id];
      this.setSelectedItems(nextIds, wasSelected ? '' : view.item.id);

      if (wasSelected) {
        return;
      }
    } else if (!wasSelected) {
      this.selectItem(view);
    }

    if (this.editingItemId() === view.item.id || this.activeTool() !== 'select') {
      return;
    }

    this.draggedItemIds = this.selectedItemIds();
    this.dragItemStartPositions = new Map(
      this.items()
        .filter(item => this.draggedItemIds.includes(item.item.id))
        .map(item => [item.item.id, { x: item.item.posX ?? 0, y: item.item.posY ?? 0 }])
    );

    const point = this.clientToCanvasPoint(event.clientX, event.clientY);
    this.dragState = {
      ...this.emptyDragState(),
      mode: 'item',
      itemId: view.item.id,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startCanvasX: point.x,
      startCanvasY: point.y,
      startItemX: view.item.posX ?? 0,
      startItemY: view.item.posY ?? 0,
    };
  }

  startResize(event: MouseEvent, view: MoodboardCanvasItem, handle: ResizeHandle): void {
    event.preventDefault();
    event.stopPropagation();

    this.selectItem(view);
    const point = this.clientToCanvasPoint(event.clientX, event.clientY);
    this.dragState = {
      ...this.emptyDragState(),
      mode: 'resize',
      itemId: view.item.id,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startCanvasX: point.x,
      startCanvasY: point.y,
      startItemX: view.item.posX ?? 0,
      startItemY: view.item.posY ?? 0,
      startWidth: this.itemWidth(view),
      startHeight: this.itemHeight(view),
      resizeHandle: handle,
    };
  }

  startRotate(event: MouseEvent, view: MoodboardCanvasItem): void {
    event.preventDefault();
    event.stopPropagation();

    const width = this.itemWidth(view);
    const height = this.itemHeight(view);

    this.selectItem(view);
    this.dragState = {
      ...this.emptyDragState(),
      mode: 'rotate',
      itemId: view.item.id,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startRotation: view.config.rotation ?? 0,
      centerX: (view.item.posX ?? 0) + width / 2,
      centerY: (view.item.posY ?? 0) + height / 2,
    };
  }

  startGroupResize(event: MouseEvent, bounds: CanvasRect, handle: ResizeHandle): void {
    event.preventDefault();
    event.stopPropagation();

    this.captureGroupTransform(bounds);
    const point = this.clientToCanvasPoint(event.clientX, event.clientY);
    this.dragState = {
      ...this.emptyDragState(),
      mode: 'groupResize',
      startClientX: event.clientX,
      startClientY: event.clientY,
      startCanvasX: point.x,
      startCanvasY: point.y,
      startItemX: bounds.x,
      startItemY: bounds.y,
      startWidth: bounds.width,
      startHeight: bounds.height,
      resizeHandle: handle,
      centerX: bounds.x + bounds.width / 2,
      centerY: bounds.y + bounds.height / 2,
    };
  }

  startGroupRotate(event: MouseEvent, bounds: CanvasRect): void {
    event.preventDefault();
    event.stopPropagation();

    this.captureGroupTransform(bounds);
    const point = this.clientToCanvasPoint(event.clientX, event.clientY);
    const centerX = bounds.x + bounds.width / 2;
    const centerY = bounds.y + bounds.height / 2;
    this.groupRotationStartAngle = Math.atan2(point.y - centerY, point.x - centerX) * 180 / Math.PI;
    this.dragState = {
      ...this.emptyDragState(),
      mode: 'groupRotate',
      startClientX: event.clientX,
      startClientY: event.clientY,
      startCanvasX: point.x,
      startCanvasY: point.y,
      centerX,
      centerY,
    };
  }

  private captureGroupTransform(bounds: CanvasRect): void {
    const selectedIds = new Set(this.selectedItemIds());
    this.groupTransformStartBounds = { ...bounds };
    this.groupTransformItems = new Map(
      this.items()
        .filter(view => selectedIds.has(view.item.id))
        .map(view => {
          const width = this.itemWidth(view);
          const height = this.itemHeight(view);
          return [view.item.id, {
            id: view.item.id,
            width,
            height,
            centerX: (view.item.posX ?? 0) + width / 2,
            centerY: (view.item.posY ?? 0) + height / 2,
            config: { ...view.config },
          }];
        })
    );
  }

  startLineEndpointDrag(event: MouseEvent, view: MoodboardCanvasItem, endpoint: LineEndpoint): void {
    event.preventDefault();
    event.stopPropagation();

    this.selectItem(view);
    this.dragState = {
      ...this.emptyDragState(),
      mode: 'endpoint',
      itemId: view.item.id,
      endpoint,
      startClientX: event.clientX,
      startClientY: event.clientY,
    };
  }

  startLineWaypointDrag(event: MouseEvent, view: MoodboardCanvasItem, waypointIndex: number): void {
    event.preventDefault();
    event.stopPropagation();

    this.selectItem(view);
    this.dragState = {
      ...this.emptyDragState(),
      mode: 'waypoint',
      itemId: view.item.id,
      waypointIndex,
      startClientX: event.clientX,
      startClientY: event.clientY,
    };
  }

  startLineSegmentBend(event: MouseEvent, view: MoodboardCanvasItem, segmentIndex: number): void {
    event.preventDefault();
    event.stopPropagation();

    const points = this.absoluteLinePoints(view);
    const start = points[segmentIndex];
    const end = points[segmentIndex + 1];
    if (!start || !end) {
      return;
    }

    const pointer = this.clientToCanvasPoint(event.clientX, event.clientY);
    const waypoint = this.projectPointOnSegment(pointer, start, end);
    const nextWaypoints = points.slice(1, -1);
    nextWaypoints.splice(segmentIndex, 0, waypoint);
    this.updateItem(view.item.id, current => this.buildLineItemFromAbsolutePoints(current, points[0].x, points[0].y, points.at(-1)!.x, points.at(-1)!.y, nextWaypoints), true);
    this.dragState = {
      ...this.emptyDragState(),
      mode: 'waypoint',
      itemId: view.item.id,
      waypointIndex: segmentIndex,
      startClientX: event.clientX,
      startClientY: event.clientY,
    };
  }

  editItem(event: MouseEvent, view: MoodboardCanvasItem): void {
    event.preventDefault();
    event.stopPropagation();

    if (this.activeTool() === 'draw') {
      return;
    }

    this.selectItem(view);
    this.editingItemId.set(view.item.id);
  }

  editDocumentItem(event: MouseEvent, view: MoodboardCanvasItem): void {
    event.preventDefault();
    event.stopPropagation();

    if (this.isPanGesture(event)) {
      this.startPanDrag(event);
      return;
    }

    if (this.activeTool() === 'draw') {
      if (event.button === 0) {
        const point = this.clientToCanvasPoint(event.clientX, event.clientY);
        this.startDrawing(point, event);
      }
      return;
    }

    this.selectItem(view);
    this.editingItemId.set(view.item.id);
    this.activeTool.set('select');
  }

  stopEditing(): void {
    const id = this.editingItemId();
    if (id) {
      this.saveItemNow(id);
    }
    this.editingItemId.set('');
  }

  updateItemText(view: MoodboardCanvasItem, text: string): void {
    this.updateItemConfig(view.item.id, config => ({ ...config, text }));
  }

  saveEditableText(event: FocusEvent, view: MoodboardCanvasItem): void {
    const target = event.currentTarget;
    if (!(target instanceof HTMLElement)) {
      this.stopEditing();
      return;
    }

    this.updateItemConfig(view.item.id, config => ({
      ...config,
      text: target.innerText.replace(/\u00A0/g, ' ').replace(/\n$/g, ''),
    }));
    this.stopEditing();
  }

  saveDocumentContent(view: MoodboardCanvasItem, content: unknown): void {
    if (!view.document) {
      return;
    }

    const document = {
      ...view.document,
      content: JSON.stringify(content),
    } as Document;

    const saved = this.documentService.saveDocument(document, null, null, this.worldId);
    this.items.update(items => items.map(item => {
      if (item.item.id !== view.item.id) {
        return item;
      }

      return {
        ...item,
        document: saved,
        documentBlocks: this.documentToPreviewBlocks(saved),
      };
    }));
    this.cdr.markForCheck();
  }

  zoomIn(anchor?: { clientX: number; clientY: number }): void {
    this.zoomBy(0.1, anchor);
  }

  zoomOut(anchor?: { clientX: number; clientY: number }): void {
    this.zoomBy(-0.1, anchor);
  }

  resetView(): void {
    this.zoom.set(0.85);
    this.panX.set(-450);
    this.panY.set(-350);
  }

  onCanvasWheel(event: WheelEvent): void {
    if (!event.ctrlKey) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    const anchor = { clientX: event.clientX, clientY: event.clientY };
    if (event.deltaY < 0) {
      this.zoomIn(anchor);
    } else {
      this.zoomOut(anchor);
    }
  }

  deleteSelected(): void {
    const ids = this.selectedItemIds();
    if (!ids.length) {
      return;
    }

    const selectedIds = new Set(ids);
    for (const id of ids) {
      const timer = this.saveTimers.get(id);
      if (timer) {
        clearTimeout(timer);
      }
      this.saveTimers.delete(id);
      this.moodboardService.deleteMoodboardItem(id);
    }

    this.items.update(items => items.filter(view => !selectedIds.has(view.item.id)));
    this.clearSelection();
    this.editingItemId.set('');
  }

  bringSelectedToFront(): void {
    const selectedIds = new Set(this.selectedItemIds());
    if (!selectedIds.size) {
      return;
    }

    const nextIndex = this.nextIndex();
    this.sortedItems()
      .filter(view => selectedIds.has(view.item.id))
      .forEach((view, offset) => this.updateItem(view.item.id, current => ({
        ...current,
        item: { ...current.item, index: nextIndex + offset },
      }), true));
  }

  sendSelectedToBack(): void {
    const selectedIds = new Set(this.selectedItemIds());
    if (!selectedIds.size) {
      return;
    }

    const minIndex = Math.min(0, ...this.items().map(view => view.item.index ?? 0));
    const selected = this.sortedItems().filter(view => selectedIds.has(view.item.id));
    selected.forEach((view, offset) => this.updateItem(view.item.id, current => ({
      ...current,
      item: { ...current.item, index: minIndex - selected.length + offset },
    }), true));
  }

  layerZIndex(view: MoodboardCanvasItem): number {
    return (view.item.index ?? 0) + 20;
  }

  lineX1(view: MoodboardCanvasItem): number {
    return view.config.x1 ?? 0;
  }

  lineY1(view: MoodboardCanvasItem): number {
    return view.config.y1 ?? this.itemHeight(view) / 2;
  }

  lineX2(view: MoodboardCanvasItem): number {
    return view.config.x2 ?? this.itemWidth(view);
  }

  lineY2(view: MoodboardCanvasItem): number {
    return view.config.y2 ?? this.itemHeight(view) / 2;
  }

  lineWaypoints(view: MoodboardCanvasItem): MoodboardPoint[] {
    return view.config.waypoints || [];
  }

  linePointsAttribute(view: MoodboardCanvasItem): string {
    return [
      { x: this.lineX1(view), y: this.lineY1(view) },
      ...this.lineWaypoints(view),
      { x: this.lineX2(view), y: this.lineY2(view) },
    ].map(point => `${point.x},${point.y}`).join(' ');
  }

  lineSegments(view: MoodboardCanvasItem): Array<{ index: number; start: MoodboardPoint; end: MoodboardPoint; midpoint: MoodboardPoint }> {
    const points = [
      { x: this.lineX1(view), y: this.lineY1(view) },
      ...this.lineWaypoints(view),
      { x: this.lineX2(view), y: this.lineY2(view) },
    ];
    return points.slice(0, -1).map((start, index) => {
      const end = points[index + 1];
      return {
        index,
        start,
        end,
        midpoint: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
      };
    });
  }

  showAnchorPoints(view: MoodboardCanvasItem): boolean {
    const isConnector = view.config.kind === 'shape' && (view.config.shapeType === 'line' || view.config.shapeType === 'arrow');
    return !isConnector && (this.isItemSelected(view.item.id) || this.dragState.mode === 'endpoint');
  }

  triggerImageUpload(): void {
    this.imageInput?.nativeElement.click();
  }

  async onImageSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';

    if (file) {
      await this.createImageItemFromFile(file, this.defaultCreatePoint());
    }
  }

  private async createImageItemFromFile(file: File, point: CanvasPoint): Promise<MoodboardCanvasItem | null> {
    const imageFile = this.normalizeImageFile(file);
    if (!imageFile) {
      return null;
    }

    const view = this.createItem({
      kind: 'image',
      width: 260,
      height: 220,
      rotation: 0,
      text: imageFile.name.replace(/\.[^.]+$/, ''),
      textAlign: 'center',
      verticalAlign: 'middle',
      textSize: DEFAULT_TEXT_SIZE,
      fill: DEFAULT_SHAPE_FILL,
      stroke: DEFAULT_SHAPE_STROKE,
      strokeWidth: 1,
    }, point.x, point.y);

    if (!view) {
      return null;
    }

    try {
      const image = await this.imageService.uploadImage(imageFile, 'MoodboardItem', view.item.id, 'moodboard');
      this.updateItemConfig(view.item.id, config => ({
        ...config,
        imageId: image.id,
        imagePath: this.imageService.referenceFor(image),
      }));
      this.saveItemNow(view.item.id);
      return view;
    } catch {
      this.moodboardService.deleteMoodboardItem(view.item.id);
      this.items.update(items => items.filter(item => item.item.id !== view.item.id));
      this.clearSelection();
      this.cdr.markForCheck();
      return null;
    }
  }

  private normalizeImageFile(file: File): File | null {
    if (file.type.startsWith('image/')) {
      return file;
    }

    const extension = file.name.split('.').pop()?.toLowerCase();
    const mimeType = extension === 'png' ? 'image/png'
      : extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg'
      : extension === 'webp' ? 'image/webp'
      : extension === 'gif' ? 'image/gif'
      : extension === 'avif' ? 'image/avif'
      : '';

    return mimeType ? new File([file], file.name, { type: mimeType }) : null;
  }

  refreshEntities(): void {
    const raw = this.moodboardService.searchEntities(this.worldId, this.entitySearchTerm());
    const table = this.entityTableFilter();
    this.entityResults.set(table ? raw.filter(entity => entity.table === table) : raw);
  }

  addEntity(entity: MoodboardEntitySearchResult): void {
    const point = this.defaultCreatePoint();
    this.createEntityItem(entity, point.x, point.y);
  }

  onEntityDragStart(event: DragEvent, entity: MoodboardEntitySearchResult): void {
    event.dataTransfer?.setData('application/lorekit-entity', JSON.stringify(entity));
    event.dataTransfer?.setData('text/plain', entity.label);
  }

  async onCanvasDrop(event: DragEvent): Promise<void> {
    event.preventDefault();
    event.stopPropagation();

    const point = this.clientToCanvasPoint(event.clientX, event.clientY);
    const raw = event.dataTransfer?.getData('application/lorekit-entity');
    if (raw) {
      try {
        this.createEntityItem(JSON.parse(raw) as MoodboardEntitySearchResult, point.x, point.y);
        return;
      } catch {
        return;
      }
    }

    const files = Array.from(event.dataTransfer?.files || []).filter(file => !!this.normalizeImageFile(file));
    if (!files.length) {
      return;
    }

    await Promise.all(files.map((file, index) => this.createImageItemFromFile(file, {
      x: point.x + index * 28,
      y: point.y + index * 28,
    })));
  }

  private createEntityItem(entity: MoodboardEntitySearchResult, x: number, y: number): void {
    const isDocument = entity.table === 'Document';
    const view = this.createItem({
      kind: 'entity',
      width: isDocument ? 360 : 220,
      height: isDocument ? 440 : 96,
      rotation: 0,
      text: entity.label,
      textAlign: 'center',
      verticalAlign: 'middle',
      textSize: DEFAULT_TEXT_SIZE,
      fill: DEFAULT_SHAPE_FILL,
      stroke: DEFAULT_SHAPE_STROKE,
      strokeWidth: 1,
      entityTable: entity.table,
      entityId: entity.id,
      renderMode: isDocument ? 'document' : 'card',
    }, x, y);

    if (view) {
      this.selectItem(view);
    }
  }

  entityCardStyle(entity: MoodboardEntitySearchResult | null): Record<string, string> {
    if (entity?.imagePath) {
      return {
        'background-image': `linear-gradient(rgba(9,9,11,0.35), rgba(9,9,11,0.78)), url(${buildImageUrl(entity.imagePath)})`,
      };
    }

    const color = this.entityColor(entity);
    return { 'background': color ? `${color}33` : '#18181b' };
  }

  entityColor(entity: MoodboardEntitySearchResult | null): string {
    if (!entity?.personalization?.contentJson) {
      return '';
    }

    try {
      return JSON.parse(entity.personalization.contentJson)?.color || '';
    }
    catch {
      return '';
    }
  }

  entityCardBackground(view: MoodboardCanvasItem): string {
    if (view.entity?.imagePath) {
      return `linear-gradient(rgba(9,9,11,0.35), rgba(9,9,11,0.78)), url(${buildImageUrl(view.entity.imagePath)})`;
    }

    const color = this.entityColor(view.entity);
    if (color) {
      return this.hexToRgba(color, 0.25);
    }

    return view.config.fill || DEFAULT_SHAPE_FILL;
  }

  fillStyle(view: MoodboardCanvasItem): string {
    return view.config.fill || DEFAULT_SHAPE_FILL;
  }

  textItemColor(view: MoodboardCanvasItem): string {
    return view.config.stroke || '#ffffff';
  }

  entityCardBorder(view: MoodboardCanvasItem): string {
    return this.entityColor(view.entity) || view.config.stroke || DEFAULT_SHAPE_STROKE;
  }

  textAlign(view: MoodboardCanvasItem): MoodboardTextAlign {
    return view.config.textAlign || 'center';
  }

  alignItems(view: MoodboardCanvasItem): string {
    const align = this.textAlign(view);
    if (align === 'left') {
      return 'flex-start';
    }

    if (align === 'right') {
      return 'flex-end';
    }

    return 'center';
  }

  justifyContent(view: MoodboardCanvasItem): string {
    const align = view.config.verticalAlign || 'middle';
    if (align === 'top') {
      return 'flex-start';
    }

    if (align === 'bottom') {
      return 'flex-end';
    }

    return 'center';
  }

  textFontSize(view: MoodboardCanvasItem): string {
    const multiplier: Record<MoodboardTextSize, number> = {
      small: 0.5,
      medium: 1,
      large: 2,
      xlarge: 4,
    };
    const base = Math.max(11, Math.min(52, this.itemHeight(view) * 0.18));
    return `${Math.round(base * multiplier[view.config.textSize || DEFAULT_TEXT_SIZE])}px`;
  }

  textLineHeight(view: MoodboardCanvasItem): string {
    const size = Number.parseFloat(this.textFontSize(view));
    return `${Math.round(size * 1.3)}px`;
  }

  imageTitleHeight(view: MoodboardCanvasItem): number {
    const multiplier: Record<MoodboardTextSize, number> = { small: 0.5, medium: 1, large: 2, xlarge: 4 };
    return Math.round(Math.max(24, Math.min(96, this.itemHeight(view) * .1 * multiplier[view.config.textSize || DEFAULT_TEXT_SIZE])));
  }

  imageTitleFontSize(view: MoodboardCanvasItem): string {
    return `${Math.round(Math.max(10, Math.min(48, this.imageTitleHeight(view) * .55)))}px`;
  }
  shapeTextColor(view: MoodboardCanvasItem): string {
    if (view.config.stroke) return view.config.stroke;
    const hex = (view.config.fill || '').trim();
    if (!/^#[0-9a-fA-F]{6}$/.test(hex)) {
      return '#18181b';
    }

    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    return luminance > 0.58 ? '#18181b' : '#ffffff';
  }

  canPanByDrag(): boolean {
    return this.isSpacePressed() || this.dragState.mode === 'pan';
  }

  isCanvasPanning(): boolean {
    return this.dragState.mode === 'pan';
  }

  shapeTransform(view: MoodboardCanvasItem): string {
    const x = view.item.posX ?? 0;
    const y = view.item.posY ?? 0;
    const width = this.itemWidth(view);
    const height = this.itemHeight(view);
    return `translate(${x} ${y}) rotate(${view.config.rotation ?? 0} ${width / 2} ${height / 2})`;
  }

  htmlItemStyle(view: MoodboardCanvasItem): Record<string, string> {
    return {
      left: `${view.item.posX ?? 0}px`,
      top: `${view.item.posY ?? 0}px`,
      width: `${this.itemWidth(view)}px`,
      height: `${this.itemHeight(view)}px`,
      transform: `rotate(${view.config.rotation ?? 0}deg)`,
      'z-index': String((view.item.index ?? 0) + 20),
    };
  }

  selectionStyle(view: MoodboardCanvasItem): Record<string, string> {
    return {
      left: `${view.item.posX ?? 0}px`,
      top: `${view.item.posY ?? 0}px`,
      width: `${this.itemWidth(view)}px`,
      height: `${this.itemHeight(view)}px`,
      transform: `rotate(${view.config.rotation ?? 0}deg)`,
      'z-index': '9000',
    };
  }

  itemWidth(view: MoodboardCanvasItem): number {
    return Math.max(MIN_ITEM_SIZE, view.config.width ?? 180);
  }

  itemHeight(view: MoodboardCanvasItem): number {
    return Math.max(MIN_ITEM_SIZE, view.config.height ?? 96);
  }

  private loadMoodboard(id: string): void {
    const moodboard = this.moodboardService.getMoodboard(id);
    if (!moodboard) {
      return;
    }

    this.moodboard.set(moodboard);
    this.worldId = this.moodboardService.getMoodboardWorldId(id) || this.worldStateService.getCurrentWorld()?.id || null;
    this.items.set((moodboard.MoodboardItems || []).map(item => this.toCanvasItem(item)));
    this.clearSelection();
    this.tabManager.updateTabTitle(this.findActiveTabId(), moodboard.name || 'Moodboard');
    this.refreshEntities();
    this.cdr.markForCheck();
  }

  private findActiveTabId(): string {
    const layout = this.tabManager.snapshot;
    const pane = layout.panes.find(item => item.id === layout.focusedPaneId);
    return pane?.activeTabId || '';
  }

  private startCreateItem(tool: MoodboardTool, point: { x: number; y: number }, event: MouseEvent): void {
    this.dragState = {
      ...this.emptyDragState(),
      mode: 'pendingCreate',
      createTool: tool,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startCanvasX: point.x,
      startCanvasY: point.y,
      startItemX: point.x,
      startItemY: point.y,
    };
  }

  private startDrawing(point: CanvasPoint, event: MouseEvent): void {
    event.preventDefault();
    this.clearSelection();
    this.editingItemId.set('');
    this.drawingPoints = [point];
    this.dragState = {
      ...this.emptyDragState(),
      mode: 'draw',
      startClientX: event.clientX,
      startClientY: event.clientY,
      startCanvasX: point.x,
      startCanvasY: point.y,
    };
    this.updateDrawingPreview();
  }

  private updateDrawing(point: CanvasPoint): void {
    const last = this.drawingPoints[this.drawingPoints.length - 1];
    if (last && Math.hypot(point.x - last.x, point.y - last.y) < DRAWING_POINT_DISTANCE) {
      return;
    }

    this.drawingPoints.push(point);
    this.updateDrawingPreview();
  }

  private finishDrawing(): void {
    const points = [...this.drawingPoints];
    this.drawingPoints = [];
    this.drawingPreview.set(null);
    this.dragState = this.emptyDragState();

    if (points.length < 2) {
      this.cdr.markForCheck();
      return;
    }

    this.createDrawingItem(points);
    this.cdr.markForCheck();
  }

  private updateDrawingPreview(): void {
    const geometry = this.buildDrawingFromPoints(this.drawingPoints);
    this.drawingPreview.set(geometry
      ? { ...geometry, stroke: this.strokeColor(), strokeWidth: DEFAULT_DRAWING_STROKE_WIDTH }
      : null);
    this.cdr.markForCheck();
  }

  private createDrawingItem(points: CanvasPoint[]): MoodboardCanvasItem | null {
    const geometry = this.buildDrawingFromPoints(points);
    if (!geometry) {
      return null;
    }

    const view = this.createItem({
      kind: 'drawing',
      width: geometry.width,
      height: geometry.height,
      rotation: 0,
      text: '',
      textAlign: 'center',
      verticalAlign: 'middle',
      fill: 'transparent',
      stroke: this.strokeColor(),
      strokeWidth: DEFAULT_DRAWING_STROKE_WIDTH,
      path: geometry.path,
      viewBox: geometry.viewBox,
    }, geometry.left, geometry.top, false);

    return view;
  }
  private createTextItem(x: number, y: number, edit = false, text = 'Texto'): MoodboardCanvasItem | null {
    const view = this.createItem({
      kind: 'text',
      width: DEFAULT_TEXT_WIDTH,
      height: DEFAULT_TEXT_HEIGHT,
      rotation: 0,
      text,
      textAlign: 'center',
      verticalAlign: 'middle',
      textSize: DEFAULT_TEXT_SIZE,
      fill: DEFAULT_SHAPE_FILL,
      stroke: DEFAULT_SHAPE_STROKE,
      strokeWidth: 0,
    }, x, y);

    if (view && edit) {
      this.editingItemId.set(view.item.id);
    }

    this.activeTool.set('select');
    return view;
  }

  private createShapeItem(shapeType: MoodboardShapeType, x: number, y: number): MoodboardCanvasItem | null {
    const isLine = shapeType === 'line' || shapeType === 'arrow';
    const view = this.createItem({
      kind: 'shape',
      shapeType,
      width: isLine ? DEFAULT_LINE_WIDTH : DEFAULT_SHAPE_WIDTH,
      height: isLine ? DEFAULT_LINE_HEIGHT : DEFAULT_SHAPE_HEIGHT,
      rotation: 0,
      text: '',
      textAlign: 'center',
      verticalAlign: 'middle',
      fill: this.fillColor(),
      stroke: this.strokeColor(),
      strokeWidth: 2,
      x1: 0,
      y1: isLine ? DEFAULT_LINE_HEIGHT / 2 : undefined,
      x2: isLine ? DEFAULT_LINE_WIDTH : undefined,
      y2: isLine ? DEFAULT_LINE_HEIGHT / 2 : undefined,
    }, x, y);
    this.activeTool.set('select');
    return view;
  }

  private createItem(config: MoodboardItemConfig, x: number, y: number, selectAfterCreate = true): MoodboardCanvasItem | null {
    const moodboardId = this.moodboard().id;
    if (!moodboardId) {
      return null;
    }

    const item = new MoodboardItem(
      '',
      JSON.stringify(config),
      Math.round(x),
      Math.round(y),
      this.nextIndex()
    );

    const saved = this.moodboardService.saveMoodboardItem(item, moodboardId);
    const view = this.toCanvasItem(saved);
    this.items.update(items => [...items, view]);
    if (selectAfterCreate) {
      this.selectItem(view);
    }
    this.cdr.markForCheck();
    return view;
  }

  private nextIndex(): number {
    const indexes = this.items().map(view => view.item.index ?? 0);
    return indexes.length ? Math.max(...indexes) + 1 : 1;
  }

  private toCanvasItem(item: MoodboardItem): MoodboardCanvasItem {
    const config = this.parseConfig(item.configJson);
    const entity = config.kind === 'entity' && config.entityTable && config.entityId
      ? this.moodboardService.getEntity(config.entityTable, config.entityId)
      : null;

    const document = config.kind === 'entity' && config.entityTable === 'Document' && config.entityId
      ? this.documentService.getDocument(config.entityId)
      : null;

    const documentBlocks = document ? this.documentToPreviewBlocks(document) : [];

    return { item, config, entity, document, documentBlocks };
  }

  private parseConfig(configJson?: string | null): MoodboardItemConfig {
    if (!configJson) {
      return {
        kind: 'text',
        width: 220,
        height: 92,
        text: '',
        textAlign: 'center',
        verticalAlign: 'middle',
        fill: DEFAULT_SHAPE_FILL,
        stroke: DEFAULT_SHAPE_STROKE,
      };
    }

    try {
      return this.withConfigDefaults(JSON.parse(configJson) as MoodboardItemConfig);
    }
    catch {
      return {
        kind: 'text',
        width: 220,
        height: 92,
        text: '',
        textAlign: 'center',
        verticalAlign: 'middle',
        fill: DEFAULT_SHAPE_FILL,
        stroke: DEFAULT_SHAPE_STROKE,
      };
    }
  }

  private withConfigDefaults(config: MoodboardItemConfig): MoodboardItemConfig {
    return {
      ...config,
      textAlign: config.textAlign || 'center',
      verticalAlign: config.verticalAlign || 'middle',
      textSize: config.textSize || DEFAULT_TEXT_SIZE,
      fill: config.fill ?? DEFAULT_SHAPE_FILL,
      stroke: config.stroke || DEFAULT_SHAPE_STROKE,
    };
  }

  private updateItemConfig(id: string, updater: (config: MoodboardItemConfig) => MoodboardItemConfig): void {
    this.updateItem(id, view => {
      const config = updater(view.config);
      return {
        ...view,
        config,
        item: {
          ...view.item,
          configJson: JSON.stringify(config),
        },
      };
    }, true);
  }

  private updateDraggedItems(dx: number, dy: number): void {
    const draggedIds = new Set(this.draggedItemIds);

    this.items.update(items => items.map(view => {
      if (!draggedIds.has(view.item.id)) {
        return view;
      }

      const start = this.dragItemStartPositions.get(view.item.id);
      if (!start) {
        return view;
      }

      return {
        ...view,
        item: {
          ...view.item,
          posX: Math.round(start.x + dx),
          posY: Math.round(start.y + dy),
        },
      };
    }));

    this.draggedItemIds.forEach(id => this.scheduleSave(id));
    this.refreshAttachedLines(new Set(this.draggedItemIds));
    this.cdr.markForCheck();
  }

  private updateItem(id: string, updater: (view: MoodboardCanvasItem) => MoodboardCanvasItem, save: boolean): void {
    this.items.update(items => items.map(view => {
      if (view.item.id !== id) {
        return view;
      }

      const next = updater(view);
      return {
        ...next,
        item: {
          ...next.item,
          configJson: JSON.stringify(next.config),
        },
      };
    }));

    if (save) {
      this.scheduleSave(id);
    }

    this.cdr.markForCheck();
  }

  private scheduleSave(id: string): void {
    const existing = this.saveTimers.get(id);
    if (existing) {
      clearTimeout(existing);
    }

    this.saveTimers.set(id, setTimeout(() => this.saveItemNow(id), 500));
  }

  private saveItemNow(id: string): void {
    const timer = this.saveTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.saveTimers.delete(id);
    }

    const view = this.items().find(item => item.item.id === id);
    const moodboardId = this.moodboard().id;

    if (view && moodboardId) {
      this.moodboardService.saveMoodboardItem(view.item, moodboardId);
    }
  }

  private flushPendingSaves(): void {
    this.saveMoodboardName();
    this.saveActiveTextEdit();

    for (const id of Array.from(this.saveTimers.keys())) {
      this.saveItemNow(id);
    }
  }

  private discardPendingSaves(): void {
    this.discardPendingSaveOnDestroy = true;
    for (const timer of this.saveTimers.values()) clearTimeout(timer);
    this.saveTimers.clear();
  }

  private saveActiveTextEdit(): void {
    const id = this.editingItemId();
    if (!id) {
      return;
    }

    const activeElement = document.activeElement;
    if (activeElement instanceof HTMLElement && activeElement.classList.contains('moodboard-editable-text')) {
      this.updateItemConfig(id, config => ({
        ...config,
        text: activeElement.innerText.replace(/\u00A0/g, ' ').replace(/\n$/g, ''),
      }));
    }

    this.saveItemNow(id);
    this.editingItemId.set('');
  }

  private onWindowTouchMove(event: TouchEvent): void {
    if (event.touches.length === 2 && this.itemTouchTransform) {
      event.preventDefault();
      this.updateItemTouchTransform(event);
      return;
    }

    if (event.touches.length === 2 && this.canvasPinchStartDistance > 0) {
      event.preventDefault();
      this.updateCanvasPinch(event);
      return;
    }

    if (this.dragState.mode === 'none') return;

    const mouseEvent = this.touchToMouseEvent(event, 'mousemove');
    if (!mouseEvent) return;

    event.preventDefault();
    this.onWindowMouseMove(mouseEvent);
  }

  private onWindowTouchEnd(): void {
    if (this.itemTouchTransform) {
      this.saveItemNow(this.itemTouchTransform.itemId);
    }
    this.itemTouchTransform = null;
    this.canvasPinchStartDistance = 0;
    this.onWindowMouseUp();
  }

  private updateCanvasPinch(event: TouchEvent): void {
    const distance = this.touchDistance(event);
    if (!distance) return;

    const nextZoom = Math.max(0.25, Math.min(2.5, this.canvasPinchStartZoom * distance / this.canvasPinchStartDistance));
    const midpoint = this.touchMidpoint(event);
    this.zoomBy(nextZoom - this.zoom(), midpoint);
  }

  private updateItemTouchTransform(event: TouchEvent): void {
    const transform = this.itemTouchTransform;
    if (!transform) return;

    const distance = this.touchDistance(event);
    if (!distance || !transform.distance) return;

    const scale = distance / transform.distance;
    const rotation = transform.rotation + (this.touchAngle(event) - transform.angle);
    this.updateItemConfig(transform.itemId, config => ({
      ...config,
      width: Math.max(MIN_ITEM_SIZE, Math.round(transform.width * scale)),
      height: Math.max(MIN_ITEM_SIZE, Math.round(transform.height * scale)),
      rotation: Math.round(rotation),
    }));
  }

  private touchDistance(event: TouchEvent): number {
    const first = event.touches[0];
    const second = event.touches[1];
    if (!first || !second) return 0;
    return Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY);
  }

  private touchAngle(event: TouchEvent): number {
    const first = event.touches[0];
    const second = event.touches[1];
    if (!first || !second) return 0;
    return Math.atan2(second.clientY - first.clientY, second.clientX - first.clientX) * 180 / Math.PI;
  }

  private touchMidpoint(event: TouchEvent): { clientX: number; clientY: number } {
    const first = event.touches[0];
    const second = event.touches[1];
    return {
      clientX: ((first?.clientX ?? 0) + (second?.clientX ?? 0)) / 2,
      clientY: ((first?.clientY ?? 0) + (second?.clientY ?? 0)) / 2,
    };
  }

  private touchToMouseEvent(event: TouchEvent, type: string): MouseEvent | null {
    const touch = event.touches[0] ?? event.changedTouches[0];
    if (!touch) return null;

    return new MouseEvent(type, {
      clientX: touch.clientX,
      clientY: touch.clientY,
      button: 0,
      buttons: 1,
    });
  }
  private onWindowMouseMove(event: MouseEvent): void {
    const state = this.dragState;
    if (state.mode === 'none') {
      return;
    }

    if (state.mode === 'pan') {
      const dx = event.clientX - state.startClientX;
      const dy = event.clientY - state.startClientY;
      this.panX.set(state.startPanX + dx);
      this.panY.set(state.startPanY + dy);
      this.cdr.markForCheck();
      return;
    }

    const point = this.clientToCanvasPoint(event.clientX, event.clientY);

    if (state.mode === 'marquee') {
      this.updateMarqueeSelection(point);
      return;
    }

    if (state.mode === 'draw') {
      this.updateDrawing(point);
      return;
    }

    if (state.mode === 'pendingCreate') {
      if (
        Math.abs(event.clientX - state.startClientX) < CREATE_DRAG_THRESHOLD &&
        Math.abs(event.clientY - state.startClientY) < CREATE_DRAG_THRESHOLD
      ) {
        return;
      }

      const view = state.createTool === 'text'
        ? this.createTextItem(state.startCanvasX, state.startCanvasY)
        : this.createShapeItem(state.createTool as MoodboardShapeType, state.startCanvasX, state.startCanvasY);

      if (!view) {
        this.dragState = this.emptyDragState();
        return;
      }

      this.dragState = {
        ...state,
        mode: 'create',
        itemId: view.item.id,
        startWidth: this.itemWidth(view),
        startHeight: this.itemHeight(view),
      };
      this.updateCreatedItem(view.item.id, point);
      return;
    }

    if (state.mode === 'groupResize') {
      this.resizeGroupFromHandle(point);
      return;
    }

    if (state.mode === 'groupRotate') {
      this.rotateGroup(point, event.ctrlKey);
      return;
    }

    const view = this.items().find(item => item.item.id === state.itemId);
    if (!view) {
      return;
    }

    const dx = point.x - state.startCanvasX;
    const dy = point.y - state.startCanvasY;
    state.moved = true;

    if (state.mode === 'item') {
      this.updateDraggedItems(dx, dy);
      return;
    }

    if (state.mode === 'create') {
      this.updateCreatedItem(state.itemId, point);
      return;
    }

    if (state.mode === 'resize') {
      this.resizeItemFromHandle(state.itemId, point);
      return;
    }

    if (state.mode === 'endpoint' && state.endpoint) {
      this.updateLineEndpoint(state.itemId, state.endpoint, point, event.ctrlKey);
      return;
    }

    if (state.mode === 'waypoint' && state.waypointIndex >= 0) {
      this.updateLineWaypoint(state.itemId, state.waypointIndex, point, event.ctrlKey);
      return;
    }

    if (state.mode === 'rotate') {
      let angle = Math.atan2(point.y - state.centerY, point.x - state.centerX) * 180 / Math.PI + 90;
      if (event.ctrlKey) {
        angle = Math.round(angle / 15) * 15;
      }
      this.updateItemConfig(state.itemId, config => ({
        ...config,
        rotation: Math.round(angle),
      }));
    }
  }

  private onWindowMouseUp(): void {
    if (this.dragState.mode === 'marquee') {
      this.selectionMarquee.set(null);
      this.marqueeBaseSelection = [];
      this.dragState = this.emptyDragState();
      this.cdr.markForCheck();
      return;
    }

    if (this.dragState.mode === 'draw') {
      this.finishDrawing();
      return;
    }

    if (this.dragState.mode === 'pendingCreate') {
      this.dragState = this.emptyDragState();
      return;
    }

    if (this.dragState.mode === 'item') {
      for (const id of this.draggedItemIds) {
        this.saveItemNow(id);
      }
    } else if (this.dragState.mode === 'groupResize' || this.dragState.mode === 'groupRotate') {
      for (const id of this.groupTransformItems.keys()) {
        this.saveItemNow(id);
      }
    } else if (this.dragState.mode !== 'none' && this.dragState.itemId) {
      this.saveItemNow(this.dragState.itemId);
    }

    this.draggedItemIds = [];
    this.dragItemStartPositions.clear();
    this.groupTransformStartBounds = null;
    this.groupTransformItems.clear();
    this.dragState = this.emptyDragState();
  }

  private onWindowCopy(event: ClipboardEvent): void {
    if (this.isTypingTarget(event.target) || !this.selectedItemIds().length || !event.clipboardData) {
      return;
    }

    const selectedIds = new Set(this.selectedItemIds());
    const payload = this.items()
      .filter(view => selectedIds.has(view.item.id))
      .map(view => ({
        id: view.item.id,
        x: view.item.posX ?? 0,
        y: view.item.posY ?? 0,
        config: JSON.parse(JSON.stringify(view.config)) as MoodboardItemConfig,
      }));

    event.clipboardData.setData('application/lorekit-moodboard-items', JSON.stringify(payload));
    event.clipboardData.setData('text/plain', `${payload.length} elemento(s) do moodboard`);
    event.preventDefault();
  }

  private onWindowPaste(event: ClipboardEvent): void {
    if (this.isTypingTarget(event.target) || !event.clipboardData) {
      return;
    }

    const data = event.clipboardData;
    const customItems = data.getData('application/lorekit-moodboard-items');
    const imageFiles = [
      ...Array.from(data.files),
      ...Array.from(data.items)
        .filter(item => item.type.startsWith('image/'))
        .map(item => item.getAsFile())
        .filter((file): file is File => !!file),
    ].filter((file, index, all) => all.findIndex(candidate =>
      candidate.name === file.name && candidate.size === file.size && candidate.type === file.type
    ) === index);
    const text = data.getData('text/plain').trim();

    if (!customItems && !imageFiles.length && !text) {
      return;
    }

    event.preventDefault();
    void this.pasteClipboardContent(customItems, imageFiles, text);
  }

  private async pasteClipboardContent(serializedItems: string, imageFiles: File[], text: string): Promise<void> {
    const point = this.defaultCreatePoint();

    if (serializedItems) {
      try {
        const source = JSON.parse(serializedItems) as Array<{ id: string; x: number; y: number; config: MoodboardItemConfig }>;
        if (Array.isArray(source) && source.length) {
          const minX = Math.min(...source.map(item => item.x));
          const minY = Math.min(...source.map(item => item.y));
          this.pasteOffset = (this.pasteOffset + 28) % 196;
          const created = source.map(item => ({
            source: item,
            view: this.createItem(JSON.parse(JSON.stringify(item.config)) as MoodboardItemConfig,
              point.x + item.x - minX + this.pasteOffset,
              point.y + item.y - minY + this.pasteOffset,
              false),
          })).filter((entry): entry is { source: { id: string; x: number; y: number; config: MoodboardItemConfig }; view: MoodboardCanvasItem } => !!entry.view);
          const idMap = new Map(created.map(entry => [entry.source.id, entry.view.item.id]));

          for (const entry of created) {
            const startAnchor = entry.view.config.startAnchor;
            const endAnchor = entry.view.config.endAnchor;
            if ((startAnchor && idMap.has(startAnchor.itemId)) || (endAnchor && idMap.has(endAnchor.itemId))) {
              this.updateItemConfig(entry.view.item.id, config => ({
                ...config,
                startAnchor: config.startAnchor && idMap.has(config.startAnchor.itemId)
                  ? { ...config.startAnchor, itemId: idMap.get(config.startAnchor.itemId)! }
                  : config.startAnchor,
                endAnchor: config.endAnchor && idMap.has(config.endAnchor.itemId)
                  ? { ...config.endAnchor, itemId: idMap.get(config.endAnchor.itemId)! }
                  : config.endAnchor,
              }));
            }
          }

          const ids = created.map(entry => entry.view.item.id);
          this.setSelectedItems(ids, ids[0]);
          return;
        }
      } catch {
        return;
      }
    }

    if (imageFiles.length) {
      const created = await Promise.all(imageFiles.map((file, index) => this.createImageItemFromFile(file, {
        x: point.x + index * 28,
        y: point.y + index * 28,
      })));
      const ids = created.filter((view): view is MoodboardCanvasItem => !!view).map(view => view.item.id);
      if (ids.length) this.setSelectedItems(ids, ids[0]);
      return;
    }

    const view = this.createTextItem(point.x, point.y, true, text);
    if (view) this.selectItem(view);
  }
  private onWindowKeyDown(event: KeyboardEvent): void {
    if (event.code === 'Space' && !this.isTypingTarget(event.target)) {
      this.isSpacePressed.set(true);
      event.preventDefault();
    }

    if (this.editingItemId()) {
      if (event.key === 'Escape') {
        this.stopEditing();
      }
      return;
    }

    if (event.key === 'Delete' || event.key === 'Backspace') {
      this.deleteSelected();
      return;
    }

    if (event.key === 'Escape') {
      this.clearSelection();
      this.activeTool.set('select');
      this.cdr.markForCheck();
    }
  }

  private onWindowKeyUp(event: KeyboardEvent): void {
    if (event.code === 'Space') {
      this.isSpacePressed.set(false);
      this.cdr.markForCheck();
    }
  }

  private isPanGesture(event: MouseEvent): boolean {
    return event.button === 1 || (event.button === 0 && this.isSpacePressed());
  }

  private startPanDrag(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.editingItemId.set('');
    this.dragState = {
      ...this.emptyDragState(),
      mode: 'pan',
      startClientX: event.clientX,
      startClientY: event.clientY,
      startPanX: this.panX(),
      startPanY: this.panY(),
    };
    this.cdr.markForCheck();
  }

  private isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) {
      return false;
    }

    return target.isContentEditable
      || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
      || !!target.closest('.codex-editor');
  }

  private zoomBy(delta: number, anchor?: { clientX: number; clientY: number }): void {
    const currentZoom = this.zoom();
    const nextZoom = Math.max(0.25, Math.min(2.5, +(currentZoom + delta).toFixed(2)));
    if (nextZoom === currentZoom) {
      return;
    }

    const rect = this.stage?.nativeElement.getBoundingClientRect();
    if (!rect) {
      this.zoom.set(nextZoom);
      return;
    }

    const clientX = anchor?.clientX ?? rect.left + rect.width / 2;
    const clientY = anchor?.clientY ?? rect.top + rect.height / 2;
    const canvasX = (clientX - rect.left - this.panX()) / currentZoom;
    const canvasY = (clientY - rect.top - this.panY()) / currentZoom;

    this.zoom.set(nextZoom);
    this.panX.set(+(clientX - rect.left - canvasX * nextZoom).toFixed(2));
    this.panY.set(+(clientY - rect.top - canvasY * nextZoom).toFixed(2));
    this.cdr.markForCheck();
  }

  private clientToCanvasPoint(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.stage?.nativeElement.getBoundingClientRect();
    if (!rect) {
      return { x: 0, y: 0 };
    }

    return {
      x: (clientX - rect.left - this.panX()) / this.zoom(),
      y: (clientY - rect.top - this.panY()) / this.zoom(),
    };
  }

  private itemBounds(view: MoodboardCanvasItem): CanvasRect {
    const x = view.item.posX ?? 0;
    const y = view.item.posY ?? 0;
    const width = this.itemWidth(view);
    const height = this.itemHeight(view);
    const radians = (view.config.rotation ?? 0) * Math.PI / 180;
    const rotatedWidth = Math.abs(Math.cos(radians)) * width + Math.abs(Math.sin(radians)) * height;
    const rotatedHeight = Math.abs(Math.sin(radians)) * width + Math.abs(Math.cos(radians)) * height;

    return {
      x: x + (width - rotatedWidth) / 2,
      y: y + (height - rotatedHeight) / 2,
      width: rotatedWidth,
      height: rotatedHeight,
    };
  }

  private rectsIntersect(first: CanvasRect, second: CanvasRect): boolean {
    return first.x <= second.x + second.width
      && first.x + first.width >= second.x
      && first.y <= second.y + second.height
      && first.y + first.height >= second.y;
  }

  private defaultCreatePoint(): { x: number; y: number } {
    const rect = this.stage?.nativeElement.getBoundingClientRect();
    if (!rect) {
      return { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 };
    }

    return this.clientToCanvasPoint(rect.left + rect.width / 2 - 110, rect.top + rect.height / 2 - 60);
  }

  private emptyDragState(): DragState {
    return {
      mode: 'none',
      itemId: '',
      startClientX: 0,
      startClientY: 0,
      startCanvasX: 0,
      startCanvasY: 0,
      startPanX: 0,
      startPanY: 0,
      startItemX: 0,
      startItemY: 0,
      startWidth: 0,
      startHeight: 0,
      startRotation: 0,
      resizeHandle: '',
      endpoint: '',
      waypointIndex: -1,
      createTool: '',
      centerX: 0,
      centerY: 0,
      moved: false,
    };
  }

  private updateCreatedItem(id: string, point: { x: number; y: number }): void {
    const state = this.dragState;

    this.updateItem(id, view => {
      const isLine = view.config.kind === 'shape' && (view.config.shapeType === 'line' || view.config.shapeType === 'arrow');

      if (isLine) {
        return this.buildLineItemFromAbsolutePoints(view, state.startCanvasX, state.startCanvasY, point.x, point.y);
      }

      const left = Math.min(state.startCanvasX, point.x);
      const top = Math.min(state.startCanvasY, point.y);
      const width = Math.max(MIN_ITEM_SIZE, Math.abs(point.x - state.startCanvasX));
      const height = Math.max(MIN_ITEM_SIZE, Math.abs(point.y - state.startCanvasY));

      return {
        ...view,
        item: {
          ...view.item,
          posX: Math.round(left),
          posY: Math.round(top),
        },
        config: {
          ...view.config,
          width: Math.round(width),
          height: Math.round(height),
        },
      };
    }, true);
  }

  private updateLineEndpoint(id: string, endpoint: LineEndpoint, point: CanvasPoint, orthogonal: boolean): void {
    this.updateItem(id, view => {
      const points = this.absoluteLinePoints(view);
      const fixedPoint = endpoint === 'start' ? points.at(-1)! : points[0];
      const snapped = this.findLineSnap(point, id);
      const nextPoint = snapped?.point || point;
      const waypoints = orthogonal
        ? this.buildOrthogonalWaypoints(endpoint === 'start' ? nextPoint : fixedPoint, endpoint === 'start' ? fixedPoint : nextPoint)
        : points.slice(1, -1);
      const updated = endpoint === 'start'
        ? this.buildLineItemFromAbsolutePoints(view, nextPoint.x, nextPoint.y, fixedPoint.x, fixedPoint.y, waypoints)
        : this.buildLineItemFromAbsolutePoints(view, fixedPoint.x, fixedPoint.y, nextPoint.x, nextPoint.y, waypoints);

      return {
        ...updated,
        config: {
          ...updated.config,
          startAnchor: endpoint === 'start' ? snapped?.anchor : updated.config.startAnchor,
          endAnchor: endpoint === 'end' ? snapped?.anchor : updated.config.endAnchor,
        },
      };
    }, true);
  }

  private updateLineWaypoint(id: string, waypointIndex: number, point: CanvasPoint, orthogonal: boolean): void {
    this.updateItem(id, view => {
      const points = this.absoluteLinePoints(view);
      const waypoints = points.slice(1, -1);
      if (!waypoints[waypointIndex]) {
        return view;
      }

      let nextPoint = point;
      if (orthogonal) {
        const previous = waypointIndex === 0 ? points[0] : waypoints[waypointIndex - 1];
        const following = waypointIndex === waypoints.length - 1 ? points.at(-1)! : waypoints[waypointIndex + 1];
        nextPoint = Math.abs(point.x - previous.x) + Math.abs(point.y - following.y) <= Math.abs(point.y - previous.y) + Math.abs(point.x - following.x)
          ? { x: point.x, y: previous.y }
          : { x: previous.x, y: point.y };
      }

      waypoints[waypointIndex] = nextPoint;
      return this.buildLineItemFromAbsolutePoints(view, points[0].x, points[0].y, points.at(-1)!.x, points.at(-1)!.y, waypoints);
    }, true);
  }

  private absoluteLinePoints(view: MoodboardCanvasItem): CanvasPoint[] {
    const x = view.item.posX ?? 0;
    const y = view.item.posY ?? 0;
    return [
      { x: x + this.lineX1(view), y: y + this.lineY1(view) },
      ...(view.config.waypoints || []).map(point => ({ x: x + point.x, y: y + point.y })),
      { x: x + this.lineX2(view), y: y + this.lineY2(view) },
    ];
  }

  private buildOrthogonalWaypoints(start: CanvasPoint, end: CanvasPoint): CanvasPoint[] {
    if (start.x === end.x || start.y === end.y) {
      return [];
    }

    return [{ x: end.x, y: start.y }];
  }

  private findLineSnap(point: CanvasPoint, lineId: string): { point: CanvasPoint; anchor: MoodboardLineAnchor } | null {
    let closest: { point: CanvasPoint; anchor: MoodboardLineAnchor; distance: number } | null = null;

    for (const view of this.items()) {
      if (view.item.id === lineId || (view.config.kind === 'shape' && (view.config.shapeType === 'line' || view.config.shapeType === 'arrow'))) {
        continue;
      }

      const center = { x: (view.item.posX ?? 0) + this.itemWidth(view) / 2, y: (view.item.posY ?? 0) + this.itemHeight(view) / 2 };
      const unrotated = this.rotatePoint(point, center, -(view.config.rotation ?? 0));
      const left = view.item.posX ?? 0;
      const top = view.item.posY ?? 0;
      const width = this.itemWidth(view);
      const height = this.itemHeight(view);
      const candidates: Array<{ side: MoodboardAnchorSide; offset: number; point: CanvasPoint }> = [
        { side: 'top', offset: this.clamp((unrotated.x - left) / width, 0, 1), point: { x: this.clamp(unrotated.x, left, left + width), y: top } },
        { side: 'right', offset: this.clamp((unrotated.y - top) / height, 0, 1), point: { x: left + width, y: this.clamp(unrotated.y, top, top + height) } },
        { side: 'bottom', offset: this.clamp((unrotated.x - left) / width, 0, 1), point: { x: this.clamp(unrotated.x, left, left + width), y: top + height } },
        { side: 'left', offset: this.clamp((unrotated.y - top) / height, 0, 1), point: { x: left, y: this.clamp(unrotated.y, top, top + height) } },
      ];

      for (const candidate of candidates) {
        const rotatedPoint = this.rotatePoint(candidate.point, center, view.config.rotation ?? 0);
        const distance = Math.hypot(point.x - rotatedPoint.x, point.y - rotatedPoint.y);
        if (distance <= LINE_SNAP_DISTANCE / this.zoom() && (!closest || distance < closest.distance)) {
          closest = {
            point: rotatedPoint,
            anchor: { itemId: view.item.id, side: candidate.side, offset: candidate.offset },
            distance,
          };
        }
      }
    }

    return closest ? { point: closest.point, anchor: closest.anchor } : null;
  }

  private resolveLineAnchor(anchor: MoodboardLineAnchor | undefined): CanvasPoint | null {
    if (!anchor) {
      return null;
    }

    const view = this.items().find(item => item.item.id === anchor.itemId);
    if (!view) {
      return null;
    }

    const left = view.item.posX ?? 0;
    const top = view.item.posY ?? 0;
    const width = this.itemWidth(view);
    const height = this.itemHeight(view);
    const offset = this.clamp(anchor.offset, 0, 1);
    const point = anchor.side === 'top' ? { x: left + width * offset, y: top }
      : anchor.side === 'right' ? { x: left + width, y: top + height * offset }
      : anchor.side === 'bottom' ? { x: left + width * offset, y: top + height }
      : { x: left, y: top + height * offset };
    return this.rotatePoint(point, { x: left + width / 2, y: top + height / 2 }, view.config.rotation ?? 0);
  }

  private refreshAttachedLines(changedIds: Set<string>): void {
    if (!changedIds.size) {
      return;
    }

    for (const line of this.items()) {
      if (line.config.kind !== 'shape' || (line.config.shapeType !== 'line' && line.config.shapeType !== 'arrow')) {
        continue;
      }

      const startAnchor = line.config.startAnchor;
      const endAnchor = line.config.endAnchor;
      if (!changedIds.has(startAnchor?.itemId || '') && !changedIds.has(endAnchor?.itemId || '')) {
        continue;
      }

      const points = this.absoluteLinePoints(line);
      const start = this.resolveLineAnchor(startAnchor) || points[0];
      const end = this.resolveLineAnchor(endAnchor) || points.at(-1)!;
      this.updateItem(line.item.id, view => this.buildLineItemFromAbsolutePoints(view, start.x, start.y, end.x, end.y, points.slice(1, -1)), true);
    }
  }

  private projectPointOnSegment(point: CanvasPoint, start: CanvasPoint, end: CanvasPoint): CanvasPoint {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    if (!lengthSquared) {
      return { ...start };
    }

    const ratio = this.clamp(((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared, 0, 1);
    return { x: start.x + dx * ratio, y: start.y + dy * ratio };
  }

  private rotatePoint(point: CanvasPoint, center: CanvasPoint, degrees: number): CanvasPoint {
    const radians = degrees * Math.PI / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const x = point.x - center.x;
    const y = point.y - center.y;
    return { x: center.x + x * cos - y * sin, y: center.y + x * sin + y * cos };
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
  }

  private buildLineItemFromAbsolutePoints(
    view: MoodboardCanvasItem,
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    waypoints: CanvasPoint[] = [],
  ): MoodboardCanvasItem {
    const points = [{ x: startX, y: startY }, ...waypoints, { x: endX, y: endY }];
    const left = Math.min(...points.map(point => point.x));
    const top = Math.min(...points.map(point => point.y));
    const right = Math.max(...points.map(point => point.x));
    const bottom = Math.max(...points.map(point => point.y));

    return {
      ...view,
      item: {
        ...view.item,
        posX: Math.round(left),
        posY: Math.round(top),
      },
      config: {
        ...view.config,
        width: Math.max(MIN_ITEM_SIZE, Math.round(right - left)),
        height: Math.max(MIN_ITEM_SIZE, Math.round(bottom - top)),
        x1: Math.round(startX - left),
        y1: Math.round(startY - top),
        x2: Math.round(endX - left),
        y2: Math.round(endY - top),
        waypoints: waypoints.map(point => ({ x: Math.round(point.x - left), y: Math.round(point.y - top) })),
      },
    };
  }
  private buildDrawingFromPoints(points: CanvasPoint[]): DrawingGeometry | null {
    if (points.length < 2) {
      return null;
    }

    const xs = points.map(point => point.x);
    const ys = points.map(point => point.y);
    const left = Math.floor(Math.min(...xs) - DRAWING_PADDING);
    const top = Math.floor(Math.min(...ys) - DRAWING_PADDING);
    const width = Math.max(MIN_ITEM_SIZE, Math.ceil(Math.max(...xs) - Math.min(...xs) + DRAWING_PADDING * 2));
    const height = Math.max(MIN_ITEM_SIZE, Math.ceil(Math.max(...ys) - Math.min(...ys) + DRAWING_PADDING * 2));
    const localPoints = points.map(point => ({
      x: point.x - left,
      y: point.y - top,
    }));

    return {
      left,
      top,
      width,
      height,
      path: this.pointsToSvgPath(localPoints),
      viewBox: `0 0 ${width} ${height}`,
    };
  }

  private pointsToSvgPath(points: CanvasPoint[]): string {
    const first = points[0];
    if (!first) {
      return '';
    }

    let path = `M ${this.roundSvgNumber(first.x)} ${this.roundSvgNumber(first.y)}`;
    if (points.length === 1) {
      return path;
    }

    for (let index = 1; index < points.length - 1; index++) {
      const current = points[index];
      const next = points[index + 1];
      const midX = (current.x + next.x) / 2;
      const midY = (current.y + next.y) / 2;
      path += ` Q ${this.roundSvgNumber(current.x)} ${this.roundSvgNumber(current.y)} ${this.roundSvgNumber(midX)} ${this.roundSvgNumber(midY)}`;
    }

    const last = points[points.length - 1];
    return `${path} L ${this.roundSvgNumber(last.x)} ${this.roundSvgNumber(last.y)}`;
  }

  private roundSvgNumber(value: number): number {
    return Math.round(value * 10) / 10;
  }

  private resizeGroupFromHandle(point: CanvasPoint): void {
    const bounds = this.groupTransformStartBounds;
    const handle = this.dragState.resizeHandle;
    const snapshots = [...this.groupTransformItems.values()];
    if (!bounds || !handle || !snapshots.length) {
      return;
    }

    const minimumScaleX = Math.max(...snapshots.map(item => MIN_ITEM_SIZE / item.width));
    const minimumScaleY = Math.max(...snapshots.map(item => MIN_ITEM_SIZE / item.height));
    const minimumWidth = bounds.width * minimumScaleX;
    const minimumHeight = bounds.height * minimumScaleY;
    let nextX = bounds.x;
    let nextY = bounds.y;
    let nextWidth = bounds.width;
    let nextHeight = bounds.height;

    if (handle.includes('e')) {
      nextWidth = Math.max(minimumWidth, point.x - bounds.x);
    }

    if (handle.includes('s')) {
      nextHeight = Math.max(minimumHeight, point.y - bounds.y);
    }

    if (handle.includes('w')) {
      const right = bounds.x + bounds.width;
      nextX = Math.min(point.x, right - minimumWidth);
      nextWidth = right - nextX;
    }

    if (handle.includes('n')) {
      const bottom = bounds.y + bounds.height;
      nextY = Math.min(point.y, bottom - minimumHeight);
      nextHeight = bottom - nextY;
    }

    const scaleX = nextWidth / bounds.width;
    const scaleY = nextHeight / bounds.height;
    this.items.update(items => items.map(view => {
      const snapshot = this.groupTransformItems.get(view.item.id);
      if (!snapshot) {
        return view;
      }

      const width = Math.max(MIN_ITEM_SIZE, snapshot.width * scaleX);
      const height = Math.max(MIN_ITEM_SIZE, snapshot.height * scaleY);
      const centerX = nextX + (snapshot.centerX - bounds.x) * scaleX;
      const centerY = nextY + (snapshot.centerY - bounds.y) * scaleY;
      let config: MoodboardItemConfig = {
        ...snapshot.config,
        width: Math.round(width),
        height: Math.round(height),
      };

      if (snapshot.config.kind === 'shape' && (snapshot.config.shapeType === 'line' || snapshot.config.shapeType === 'arrow')) {
        config = {
          ...config,
          x1: (snapshot.config.x1 ?? 0) * scaleX,
          y1: (snapshot.config.y1 ?? snapshot.height / 2) * scaleY,
          x2: (snapshot.config.x2 ?? snapshot.width) * scaleX,
          y2: (snapshot.config.y2 ?? snapshot.height / 2) * scaleY,
        };
      }

      return {
        ...view,
        item: {
          ...view.item,
          posX: Math.round(centerX - width / 2),
          posY: Math.round(centerY - height / 2),
          configJson: JSON.stringify(config),
        },
        config,
      };
    }));

    this.groupTransformItems.forEach(item => this.scheduleSave(item.id));
    this.cdr.markForCheck();
  }

  private rotateGroup(point: CanvasPoint, snapToGrid: boolean): void {
    const bounds = this.groupTransformStartBounds;
    if (!bounds || !this.groupTransformItems.size) {
      return;
    }

    const centerX = bounds.x + bounds.width / 2;
    const centerY = bounds.y + bounds.height / 2;
    const currentAngle = Math.atan2(point.y - centerY, point.x - centerX) * 180 / Math.PI;
    let angleDelta = currentAngle - this.groupRotationStartAngle;

    while (angleDelta > 180) {
      angleDelta -= 360;
    }
    while (angleDelta < -180) {
      angleDelta += 360;
    }

    if (snapToGrid) {
      angleDelta = Math.round(angleDelta / 15) * 15;
    }

    const radians = angleDelta * Math.PI / 180;
    const cosine = Math.cos(radians);
    const sine = Math.sin(radians);

    this.items.update(items => items.map(view => {
      const snapshot = this.groupTransformItems.get(view.item.id);
      if (!snapshot) {
        return view;
      }

      const offsetX = snapshot.centerX - centerX;
      const offsetY = snapshot.centerY - centerY;
      const rotatedCenterX = centerX + offsetX * cosine - offsetY * sine;
      const rotatedCenterY = centerY + offsetX * sine + offsetY * cosine;
      const rotation = Math.round((((snapshot.config.rotation ?? 0) + angleDelta + 180) % 360 + 360) % 360 - 180);
      const config = { ...snapshot.config, rotation };

      return {
        ...view,
        item: {
          ...view.item,
          posX: Math.round(rotatedCenterX - snapshot.width / 2),
          posY: Math.round(rotatedCenterY - snapshot.height / 2),
          configJson: JSON.stringify(config),
        },
        config,
      };
    }));

    this.groupTransformItems.forEach(item => this.scheduleSave(item.id));
    this.cdr.markForCheck();
  }

  private resizeItemFromHandle(id: string, point: { x: number; y: number }): void {
    const state = this.dragState;
    const handle = state.resizeHandle;
    let nextX = state.startItemX;
    let nextY = state.startItemY;
    let nextWidth = state.startWidth;
    let nextHeight = state.startHeight;

    if (handle.includes('e')) {
      nextWidth = Math.max(MIN_ITEM_SIZE, point.x - state.startItemX);
    }

    if (handle.includes('s')) {
      nextHeight = Math.max(MIN_ITEM_SIZE, point.y - state.startItemY);
    }

    if (handle.includes('w')) {
      const right = state.startItemX + state.startWidth;
      nextX = Math.min(point.x, right - MIN_ITEM_SIZE);
      nextWidth = right - nextX;
    }

    if (handle.includes('n')) {
      const bottom = state.startItemY + state.startHeight;
      nextY = Math.min(point.y, bottom - MIN_ITEM_SIZE);
      nextHeight = bottom - nextY;
    }

    this.updateItem(id, view => ({
      ...view,
      item: {
        ...view.item,
        posX: Math.round(nextX),
        posY: Math.round(nextY),
      },
      config: {
        ...view.config,
        width: Math.round(nextWidth),
        height: Math.round(nextHeight),
      },
    }), true);
  }

  private documentToPreviewBlocks(document: Document | null): DocumentPreviewBlock[] {
    if (!document?.content) {
      return [];
    }

    return LorekitDocumentCodec.toPreviewBlocks(
      LorekitDocumentCodec.deserialize(document.content),
    );
  }
  private hexToRgba(hex: string, opacity: number): string {
    const value = hex.trim();
    if (!/^#[0-9a-fA-F]{6}$/.test(value)) {
      return value;
    }

    const r = parseInt(value.slice(1, 3), 16);
    const g = parseInt(value.slice(3, 5), 16);
    const b = parseInt(value.slice(5, 7), 16);

    return `rgba(${r}, ${g}, ${b}, ${opacity})`;
  }
}
