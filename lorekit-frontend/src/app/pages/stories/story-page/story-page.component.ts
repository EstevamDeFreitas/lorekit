import { CdkDrag, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { ImageUploaderComponent } from '../../../components/ImageUploader/image-uploader.component';
import { EntityAtlasBackgroundComponent } from '../../../components/entity-atlas-background/entity-atlas-background.component';
import { ComboBoxComponent } from '../../../components/combo-box/combo-box.component';
import { Dialog } from '@angular/cdk/dialog';
import { PersonalizationComponent, type SharedPersonalization } from '../../../components/personalization/personalization.component';
import { getIrpwLifeStatus } from '../../../models/irpw-rules.model';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { MOODBOARD_ACCENT_PALETTE } from '../../../theme/moodboard-color-palette';
import { StoryNavigationService } from '../../../services/story-navigation.service';
import { WORKSPACE_TAB_CONTEXT } from '../../../models/workspace-tab-context';
import { FLUSH_PENDING_SAVES_EVENT, pendingSaveEventMatchesTab, type PendingSaveEventDetail } from '../../../utils/pending-save-event';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { A11yModule } from '@angular/cdk/a11y';
import {
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
} from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import {
  buildNpcRoll,
  calculateNpc,
  buildRollFormula,
  buildTacticalRollPreview,
  parseRollFormula,
  npcRollActions,
  renderStoryText,
  type ConditionImpact,
  type StoryMessage,
  type StoryMessageInput,
  type StorySheetField,
  type StoryRollInput,
  type StoryRollKind,
  type StorySpeaker,
} from '@lorekit/ironpaw';
import {
  StoryClientService,
  type StoryDraftAttachment,
  type StoryDraftLine,
} from '../../../services/story-client.service';
import { StoryNotificationsService } from '../../../services/story-notifications.service';
import {
  StorySharingService,
  type StorySharingPreview,
  type StorySharingSource,
  type StorySheetFieldSelection,
} from '../../../services/story-sharing.service';
import { AuthService } from '../../../services/auth.service';
import { StoryImageComponent } from '../story-image/story-image.component';
import { ButtonComponent } from '../../../components/button/button.component';
import { IconButtonComponent } from '../../../components/icon-button/icon-button.component';
import { TabManagerService } from '../../../services/tab-manager.service';

type Attachment = StoryDraftAttachment;

function normalizeSearch(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

type StoryAlert = { text: string; kind: 'notice' | 'warning' | 'error' };

@Component({
  selector: 'app-story-page',
  imports: [CdkDrag, CdkDragHandle, CdkDropList, EntityAtlasBackgroundComponent, ReactiveFormsModule, RouterLink, DatePipe, NgTemplateOutlet, A11yModule, StoryImageComponent, ButtonComponent, IconButtonComponent, ComboBoxComponent],
  templateUrl: './story-page.component.html',
  styleUrl: './story-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StoryPageComponent implements AfterViewInit {
  readonly client = inject(StoryClientService);
  readonly notifications = inject(StoryNotificationsService);
  readonly auth = inject(AuthService);
  private readonly sharing = inject(StorySharingService);
  private readonly tabs = inject(TabManagerService);
  private readonly navigation = inject(StoryNavigationService);
  private readonly tab = inject(WORKSPACE_TAB_CONTEXT, { optional: true });
  readonly active = computed(() => this.tab?.active() ?? true);
  private readonly router = inject(Router);
  private readonly zone = inject(NgZone);
  private readonly destroy = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly sanitizer = inject(DomSanitizer);
  private previousAccount = this.auth.user()?.id ?? null;
  private readonly timeline = viewChild<ElementRef<HTMLElement>>('timeline');
  private storyRollTrigger: HTMLElement | null = null;
  private readonly composer =
    viewChild<ElementRef<HTMLTextAreaElement>>('composer');
  readonly error = signal('');

  private readonly mobileTracker = window.matchMedia('(max-width: 760px)');
  readonly trackerOpen = signal(!this.mobileTracker.matches);
  readonly alerts = signal<StoryAlert[]>([]);
  readonly toast = signal<StoryAlert | null>(null);
  private readonly alertScope = computed(() => JSON.stringify([this.auth.user()?.id, this.client.current()?.story.id]));
  private readonly resetAlerts = effect(() => {
    this.alertScope();
    this.alerts.set([]);
    this.toast.set(null);
    this.trackerOpen.set(!this.mobileTracker.matches);
  });
  private readonly clientErrors = effect(() => this.notify(this.client.error(), 'error'));
  private readonly cacheWarnings = effect(() => this.notify(this.client.cache.warning(), 'warning'));
  private readonly expireToast = effect(cleanup => {
    if (!this.toast()) return;
    const timeout = setTimeout(() => this.toast.set(null), 10000);
    cleanup(() => clearTimeout(timeout));
  });

  private notify(text: string | null | undefined, kind: StoryAlert['kind'] = 'notice') {
    if (!text) return;
    const alert = { text, kind };
    this.alerts.update(history => [alert, ...history].slice(0, 100));
    this.toast.set(alert);
  }

  private reportError(text: string) {
    this.error.set(text);
    this.notify(text, 'error');
  }
  readonly busy = signal(false);
  readonly sending = signal(false);
  readonly panel = signal<
    'none' | 'scene' | 'locutors' | 'share' | 'members' | 'preferences' | 'roll' | 'sheet-field'
  >('none');
  readonly sceneId = signal('');
  private readonly sheetSources = signal<StorySharingSource[]>([]);
  readonly sheetCharacterId = signal<string | null>(null);
  readonly sheetCharacters = computed(() => {
    const storyId = this.client.current()?.story.id;
    if (!storyId || !this.sceneId()) return [];
    const sources = new Map(this.sheetSources().map(source => [source.id, source]));
    return this.visibleSpeakers().flatMap(speaker => {
      if (speaker.kind !== 'character') return [];
      try {
        const source = sources.get(localStorage.getItem(`story-sheet:${storyId}:${speaker.id}`) ?? '');
        return source ? [{ speaker, source }] : [];
      } catch {
        return [];
      }
    });
  });
  readonly selectedSheetCharacter = computed(() =>
    this.sheetCharacters().find(entry => entry.speaker.id === this.sheetCharacterId()),
  );
  readonly sheetFields = signal<StorySheetFieldSelection[]>([]);
  readonly sheetFieldPreview = signal<StorySheetField | null>(null);
  readonly sheetFieldMedia = signal<Array<StoryDraftAttachment & { url: string }>>([]);
  readonly sheetFieldLoading = signal(false);
  readonly sheetFieldIndex = signal('');
  readonly sheetFieldOptions = computed(() => this.sheetFields().map((field, index) => ({
    id: String(index), label: field.label,
  })));
  private sheetSelection = 0;
  private readonly disposeSheetMedia = effect(onCleanup => {
    const media = this.sheetFieldMedia();
    onCleanup(() => media.forEach(entry => URL.revokeObjectURL(entry.url)));
  });
  private sheetFieldOperation: StoryMessageInput | null = null;

  async openSheetSharing(): Promise<void> {
    const storyId = this.client.current()?.story.id;
    const account = this.auth.user()?.id;
    await this.act(async () => {
      const sources = await this.sharing.sheetSources();
      if (storyId !== this.client.current()?.story.id || account !== this.auth.user()?.id) return;
      this.sheetSources.set(sources);
      this.sheetCharacterId.set(null);
      this.sheetFields.set([]);
      this.selectSheetField(null);
      this.panel.set('sheet-field');
    });
  }

  selectSheetCharacter(id: string): void {
    this.sheetCharacterId.set(id);
    const source = this.selectedSheetCharacter()?.source;
    this.sheetFields.set([]);
    this.selectSheetField(null);
    if (source) {
      try { this.sheetFields.set(this.sharing.sheetFields(source)); }
      catch (error) { this.fail(error); }
    }
  }

  selectSheetField(field: StorySheetFieldSelection | null, index = ''): void {
    const selection = ++this.sheetSelection;
    this.sheetFieldMedia.set([]);
    this.sheetFieldLoading.set(false);
    this.sheetFieldIndex.set(index);
    this.sheetFieldPreview.set(field ? { character: field.character, label: field.label, value: field.value } : null);
    this.sheetFieldOperation = null;
    if (!field?.images?.length || field.images.length > 4) return;
    this.sheetFieldLoading.set(true);
    void this.sharing.sheetFieldImages(field.images).then(files => {
      if (selection !== this.sheetSelection) return;
      this.sheetFieldMedia.set(files.map(file => ({
        file, id: crypto.randomUUID(), uploaded: false, url: URL.createObjectURL(file),
      })));
    }).catch(error => {
      if (selection === this.sheetSelection) {
        this.sheetFieldPreview.set(null);
        this.fail(error);
      }
    }).finally(() => {
      if (selection === this.sheetSelection) this.sheetFieldLoading.set(false);
    });
  }

  selectSheetFieldIndex(index: string | null): void {
    this.selectSheetField(index ? this.sheetFields().at(Number(index)) ?? null : null, index ?? '');
  }

  async shareSheetField(): Promise<void> {
    const storyId = this.client.current()?.story.id;
    const sceneId = this.sceneId();
    const account = this.auth.user()?.id;
    const speaker = this.selectedSpeaker();
    const field = this.sheetFieldPreview();
    if (!storyId || !speaker || !field || !this.sceneId() || this.busy() || this.sheetFieldLoading() || !this.client.canWrite()) return;
    await this.act(async () => {
      const assetIds = this.sheetFieldOperation?.assetIds ?? await this.uploadAttachments(storyId, this.sheetFieldMedia());
      if (storyId !== this.client.current()?.story.id || account !== this.auth.user()?.id || sceneId !== this.sceneId()) return;
      const input = this.sheetFieldOperation ??= {
        version: 1, operationId: crypto.randomUUID(), sceneId,
        speakerId: speaker.id, revisionId: speaker.revision.id, text: '', assetIds, sheetField: field,
      };
      const message = await this.client.send(input, false);
      if (storyId !== this.client.current()?.story.id || account !== this.auth.user()?.id) return;
      this.selectSheetField(null);
      this.closePanel();
      this.scrollToMessage(message.id);
    });
  }
  private readonly dialog = inject(Dialog);
  readonly sidebarUrl = signal<string | null>(null);
  readonly appearanceAccent = computed(() => {
    const detail = this.client.current();
    return detail?.scenes.find(scene => scene.id === this.sceneId())?.color || detail?.story.color || null;
  });

  private readonly sidebarImageEffect = effect(onCleanup => {
    const story = this.client.current()?.story;
    this.sidebarUrl.set(null);
    if (!story?.sidebarAssetId) return;
    let active = true;
    const release = this.client.retainImage(story.id, story.sidebarAssetId);
    onCleanup(() => { active = false; release(); });
    void this.client.imageUrl(story.id, story.sidebarAssetId).then(url => {
      if (active) this.sidebarUrl.set(url);
    }).catch(() => undefined);
  });

  openAppearance(scene = false): void {
    const detail = this.client.current();
    if (!detail || !this.client.canWrite() || (!scene && detail.member.role !== 'owner')) return;
    const storyId = detail.story.id;
    const account = this.auth.user()?.id;
    const sceneId = scene ? this.sceneId() : null;
    if (scene && !sceneId) return;
    let image: StoryDraftAttachment | null = null;
    const data: SharedPersonalization = {
      title: scene ? 'Personalização da cena' : 'Personalização da história',
      color: (sceneId ? detail.scenes.find(item => item.id === sceneId)?.color : detail.story.color) ?? null,
      ...(scene ? {} : { background: { url: this.sidebarUrl(), exists: !!detail.story.sidebarAssetId } }),
      save: async ({ color, background }) => {
        if (this.client.current()?.story.id !== storyId || this.auth.user()?.id !== account || !this.client.canWrite())
          throw new Error('Reabra a história para salvar a personalização.');
        if (background && image?.file !== background)
          image = { id: crypto.randomUUID(), file: background, uploaded: false };
        if (background && image) await this.uploadAttachments(storyId, [image]);
        await this.client.api.updateAppearance(storyId, {
          version: 1, operationId: crypto.randomUUID(), color,
          ...(sceneId ? { sceneId } : background === null ? { sidebarAssetId: null }
            : background && image ? { sidebarAssetId: image.id } : {}),
        });
        await this.client.refreshCurrent();
      },
    };
    this.dialog.open(PersonalizationComponent, {
      data, ariaLabel: data.title,
    });
  }
  readonly speakerId = signal('');
  readonly speakerPickerOpen = signal(false);
  readonly editingDraftId = signal<string | null>(null);
  readonly editingMessageId = signal<string | null>(null);
  readonly editingMessageText = signal('');
  readonly savingMessageEdit = signal(false);
  readonly assetRoute = signal<string | null>(null);
  readonly requestedStory = signal<string | null>(null);
  readonly inviteToken = signal<string | null>(null);
  readonly inviteLink = signal('');
  readonly members = signal<
    Array<{ userId: string; name: string | null; role: string }>
  >([]);
  readonly sources = signal<StorySharingSource[]>([]);
  readonly sourceSearch = signal('');
  readonly sharePreview = signal<StorySharingPreview | null>(null);
  readonly sharedActions = signal<Set<string>>(new Set());
  readonly sharePortrait = signal(true);
  readonly attachments = signal<Attachment[]>([]);
  setBackgroundAttachment(id: string, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.attachments.update(attachments => attachments.map(attachment =>
      attachment.id === id ? { ...attachment, useAsBackground: checked } : attachment,
    ));
    this.rememberDraft(this.text.value);
  }

  backgroundForMessage(message: StoryMessage): string | null {
    return [...message.assets].reverse().find(asset => asset.useAsBackground)?.id ?? null;
  }
  readonly queuedMessages = signal<StoryDraftLine[]>([]);
  readonly insertBeforeId = signal<string | null>(null);
  readonly insertionIndex = computed(() => this.queuedMessages().findIndex(line => line.id === this.insertBeforeId()));
  readonly queueAnnouncement = signal('');
  private draftEditOrigin: { sceneId: string; speakerId: string } | null = null;
  private restoredDraftStoryId: string | null = null;
  readonly incidentalPortrait = signal<File | null>(null);
  readonly atEnd = signal(true);
  readonly backgroundUrl = signal<string | null>(null);
  readonly composerExpanded = signal(false);
  readonly textColor = signal('#facc15');
  readonly textColors = MOODBOARD_ACCENT_PALETTE;
  readonly colorPickerOpen = signal(false);
  private backgroundKey = '';
  private releaseBackground: (() => void) | null = null;
  readonly rollRevision = signal(0);
  readonly text = new FormControl('', { nonNullable: true });
  readonly sceneTitle = new FormControl('', { nonNullable: true });
  readonly speakerName = new FormControl('', { nonNullable: true });
  readonly speakerColor = new FormControl('#d4d4d8', { nonNullable: true });
  readonly sourceName = new FormControl('', { nonNullable: true });
  readonly sourceColor = new FormControl('#d4d4d8', { nonNullable: true });
  readonly rollKinds = [
    { id: 'test', name: 'Teste comum' }, { id: 'attack', name: 'Ataque' }, { id: 'defense', name: 'Defesa' },
  ];
  readonly effects = [
    { id: 'none', name: 'Nenhum' }, { id: 'modifier', name: 'Modificador fixo' },
    { id: 'minus-dice', name: 'Redução de dados' }, { id: 'disadvantage', name: 'Desvantagem' },
  ];
  readonly destinations = computed(() => (this.client.current()?.speakers ?? [])
    .filter(s => s.publisherUserId === this.auth.user()?.id && s.kind === this.sharePreview()?.source.kind &&
      (s.kind === 'character' || s.sceneId === this.sceneId()))
    .map(s => ({ id: s.id, name: 'Atualizar ' + s.revision.name + ' · revisão ' + s.revision.number })));
  readonly targets = computed(() => this.visibleSpeakers().map(s => ({ id: s.id, name: s.revision.name })));
  readonly relatedRolls = computed(() => this.previousRolls().map(m => ({
    id: m.id, name: m.speaker.name + ' · ' + m.roll?.actionName,
  })));
  readonly existingSpeakerId = new FormControl('', { nonNullable: true });
  readonly removingSpeakerId = signal('');
  readonly rollForm = this.fb.group({
    bonusSource: this.fb.control<'attribute' | 'perception'>('attribute'),
    perceptionId: '',
    kind: this.fb.control<Exclude<StoryRollKind, 'free'>>('test'),
    actionId: '',
    manualModifier: 0,
    target: new FormControl<number | null>(null),
    competenceId: '',
    targetSpeakerId: '',
    relatedRollMessageId: '',
    conditionLabel: '',
    conditionType: this.fb.control<
      'none' | 'modifier' | 'minus-dice' | 'disadvantage'
    >('none'),
    conditionValue: 0,
  });
  readonly rollSpeakerId = signal<string | null>(null);
  readonly rollBonusOptions = [
    { id: 'attribute', name: 'Atributo da perícia' },
    { id: 'perception', name: 'Percepção' },
  ];
  readonly rollCustomFormula = signal<string | null>(null);
  readonly validCharacterFormula = computed(() => {
    const formula = this.rollCustomFormula();
    if (formula === null) return true;
    const parsed = parseRollFormula(formula);
    return !!parsed && Math.abs(parsed.modifier) <= 1000;
  });
  readonly rollPerceptions = computed(() => {
    const mechanics = this.rollSpeaker()?.revision.mechanics;
    return mechanics?.kind === 'character' ? mechanics.actions.filter(action => action.id.startsWith('perception:')) : [];
  });
  readonly freeRollForm = this.fb.group({ name: '', formula: '1d10' });
  readonly validFreeFormula = computed(() => {
    this.rollRevision();
    const { formula } = this.freeRollForm.getRawValue();
    const parsed = parseRollFormula(formula);
    return !!parsed && Math.abs(parsed.modifier) <= 1000;
  });
  readonly validFreeRoll = computed(() => {
    this.rollRevision();
    const { name } = this.freeRollForm.getRawValue();
    return !!name.trim() && name.length <= 120 && this.validFreeFormula();
  });
  readonly visibleSpeakers = computed(
    () =>
      this.client
        .current()
        ?.speakers.filter(
          (speaker) => !speaker.sceneId || speaker.sceneId === this.sceneId(),
        ) ?? [],
  );
  readonly sceneCombatants = computed(() => {
    const sceneId = this.sceneId();
    const npcStates = new Map(this.client.current()?.npcStates
      ?.filter(state => state.sceneId === sceneId).map(state => [state.speakerId, state]));
    return this.visibleSpeakers().filter(speaker => speaker.kind === 'character' || speaker.kind === 'npc').map((speaker) => {
      const mechanics = speaker.revision.mechanics;
      const vitals = mechanics?.kind === 'character' ? mechanics.vitals : undefined;
      const npcState = npcStates.get(speaker.id);
      let npcBase: ReturnType<typeof calculateNpc> = null;
      if (mechanics?.kind === 'npc') {
        try { npcBase = calculateNpc(mechanics.definition); } catch { /* Invalid older revision. */ }
      }
      const current = npcState ? npcState.current : vitals?.current ?? npcBase?.life ?? null;
      const maximum = vitals?.maximum ?? npcBase?.life ?? null;
      return {
        speaker, npcState,
        current,
        maximum,
        lifeStatus: getIrpwLifeStatus(current, maximum),
        mana: vitals?.mana,
        vigor: vitals?.vigor,
        temporary: vitals?.temporary ?? null,
        conditions: npcState?.conditions ?? vitals?.conditions ?? [],
        hasConditions: !!vitals || speaker.kind === 'npc',
        resistancePoints: vitals?.resistance,
        npcResistancePoints: npcState?.resistancePoints === undefined ? npcBase?.resistance ?? null : npcState.resistancePoints,
        npcMaximumResistance: npcBase?.resistance ?? null,
        resistances: npcState?.resistances ?? (mechanics?.kind === 'npc' ? mechanics.definition.resistances : ''),
      };
    });
  });
  readonly characterCombatants = computed(() => this.sceneCombatants().filter(entry => entry.speaker.kind === 'character'));
  readonly npcCombatants = computed(() => this.sceneCombatants().filter(entry => entry.speaker.kind === 'npc'));
  readonly combatantDetailsId = signal<string | null>(null);
  readonly lifeStatusLabels = {
    healthy: 'Saudável', injured: 'Ferido', critical: 'Crítico',
    'critically-injured': 'Criticamente ferido', undefined: 'Sem vida definida',
  } as const;
  readonly npcEdit = signal<{ storyId: string; sceneId: string; speakerId: string; revision: number } | null>(null);
  readonly npcLife = new FormControl<number | null>(null);
  readonly npcResistancePoints = new FormControl<number | null>(null);
  readonly npcConditions = new FormControl('', { nonNullable: true });
  readonly npcResistances = new FormControl('', { nonNullable: true });

  editNpc(entry: ReturnType<StoryPageComponent['npcCombatants']>[number]): void {
    const storyId = this.client.current()?.story.id;
    const sceneId = this.sceneId();
    if (!storyId || !sceneId || !this.client.canWrite()) return;
    this.npcLife.setValue(entry.current);
    this.npcResistancePoints.setValue(entry.npcResistancePoints);
    this.npcConditions.setValue(entry.conditions.join('\n'));
    this.npcResistances.setValue(entry.resistances);
    this.npcEdit.set({ storyId, sceneId, speakerId: entry.speaker.id, revision: entry.npcState?.revision ?? 0 });
  }

  async saveNpc(): Promise<void> {
    const edit = this.npcEdit();
    if (!edit || edit.storyId !== this.client.current()?.story.id || edit.sceneId !== this.sceneId() ||
      this.busy() || !this.client.canWrite()) return;
    await this.act(async () => {
      try {
        await this.client.api.updateNpcState(edit.storyId, edit.sceneId, edit.speakerId, {
          version: 1, operationId: crypto.randomUUID(), revision: edit.revision,
          current: this.npcLife.value,
          resistancePoints: this.npcResistancePoints.value,
          conditions: this.npcConditions.value.split('\n').map(value => value.trim()).filter(Boolean),
          resistances: this.npcResistances.value,
        });
      } catch (error) {
        if (error instanceof HttpErrorResponse && error.status === 409) await this.client.refreshCurrent();
        throw error;
      }
      this.npcEdit.set(null);
      await this.client.refreshCurrent();
    });
  }
  openCombatantSheet(speakerId: string, name: string): void {
    const storyId = this.client.current()?.story.id;
    let characterId: string | null = null;
    try { characterId = storyId ? localStorage.getItem(`story-sheet:${storyId}:${speakerId}`) : null; } catch { /* Fall back to the sheet list. */ }
    if (characterId) this.tabs.openTab('CharacterSheet', characterId, name, 'fa-solid fa-user');
    else void this.router.navigate(['/app/character-sheet']);
  }
  readonly selectedSpeaker = computed(
    () =>
      this.visibleSpeakers().find(
        (speaker) => speaker.id === this.speakerId(),
      ) ?? null,
  );
  readonly rollSpeaker = computed(() => this.visibleSpeakers().find(speaker => speaker.id === this.rollSpeakerId()) ?? null);
  readonly filteredSources = computed(() => {
    const query = normalizeSearch(this.sourceSearch());
    if (!query) return [];
    return this.sources()
      .filter((source) =>
        normalizeSearch(
          `${source.name} ${source.kind === 'npc' ? 'PNJ' : 'Personagem'}`,
        ).includes(query),
      )
      .slice(0, 8);
  });
  readonly rollActions = computed(() => {
    const mechanics = this.rollSpeaker()?.revision.mechanics;
    return mechanics?.kind === 'character'
      ? mechanics.actions
      : mechanics?.kind === 'npc'
        ? npcRollActions(mechanics.definition)
        : [];
  });
  readonly characterRollActions = computed(() => [
    { id: 'no-skill', name: 'Sem perícia' }, ...this.rollActions(),
  ]);
  readonly competencies = computed(() => {
    this.rollRevision();
    const mechanics = this.rollSpeaker()?.revision.mechanics;
    if (mechanics?.kind !== 'npc') return [];
    const action = this.rollActions().find(
      (action) => action.id === this.rollForm.controls.actionId.value,
    );
    return mechanics.definition.tags.filter(
      (tag) =>
        tag.type === 'competence' &&
        (!tag.attribute || tag.attribute === action?.attribute),
    );
  });
  readonly preview = computed(() => {
    this.rollRevision();
    const mechanics = this.rollSpeaker()?.revision.mechanics,
      input = this.rollForm.getRawValue();
    try {
      if (mechanics?.kind === 'npc')
        return buildNpcRoll(
          mechanics.definition,
          input.actionId,
          input.competenceId || null,
          this.conditionImpacts(),
          input.manualModifier,
        );
      if (mechanics?.kind !== 'character') return null;
      const action = input.actionId === 'no-skill'
        ? { id: 'no-skill', skillLevel: 0, sourceLabel: '', sourceValue: 0, impacts: [], perceptionImpacts: undefined }
        : mechanics.actions.find(action => action.id === input.actionId);
      if (!action) return null;
      const source = input.bonusSource === 'perception'
        ? this.rollPerceptions().find(perception => perception.id === input.perceptionId)
        : action.id === 'no-skill' ? null : action;
      return buildTacticalRollPreview(
        action.skillLevel,
        source ? { key: 'source', label: source.sourceLabel, value: source.sourceValue, category: 'source' } : null,
        input.manualModifier,
        [...(input.bonusSource === 'perception' ? action.perceptionImpacts ?? action.impacts : action.impacts),
          ...this.conditionImpacts()],
      );
    } catch {
      return null;
    }
  });
  readonly groups = computed(() =>
    (this.client.current()?.scenes ?? []).map((scene) => ({
      scene,
      messages: this.client
        .messages()
        .filter((message) => message.sceneId === scene.id),
    })),
  );
  readonly previousRolls = computed(() =>
    this.client.messages().filter((message) => message.roll),
  );
  readonly renderText = renderStoryText;
  renderFormattedText(text: string): SafeHtml {
    // The formatter escapes message content and only emits a validated hex color.
    return this.sanitizer.bypassSecurityTrustHtml(renderStoryText(text));
  }
  readonly formula = buildRollFormula;
  readonly statusLabels = {
    success: 'Sucesso',
    near: 'Por pouco',
    fail: 'Falha',
    neutral: 'Sem dificuldade definida',
  };
  private pending: {
    input: StoryMessageInput | StoryRollInput;
    roll: boolean;
    draftId?: string;
  } | null = null;
  private readObserver: IntersectionObserver | null = null;
  private readObserverRoot: HTMLElement | null = null;
  private observedMessages = new WeakSet<Element>();
  private readonly seen = new Set<string>();
  private readTimer: ReturnType<typeof setTimeout> | null = null;
  private timelineFrame: number | null = null;
  private timelineFollow = false;
  private timelineForceEnd = false;
  private messageScrollFrame: number | null = null;
  private lastScrollPresence: boolean | null = null;
  private lastTimelineStoryId: string | null = null;
  private lastTimelineFirstMessageId: string | null = null;
  private lastTimelineMessageId: string | null = null;
  private lastTimelineMessageCount = 0;
  private lastTimelineRoot: HTMLElement | null = null;
  private readonly timelineScrollListener = () => this.onScroll();

  constructor() {
    const resetTracker = () => this.trackerOpen.set(!this.mobileTracker.matches);
    this.mobileTracker.addEventListener('change', resetTracker);
    this.destroy.onDestroy(() => this.mobileTracker.removeEventListener('change', resetTracker));
    const flushDraft = (event: Event) => {
      const detail = (event as CustomEvent<PendingSaveEventDetail>).detail;
      if (!pendingSaveEventMatchesTab(detail, this.tab?.tabId)) return;
      this.rememberDraft(this.text.value);
      detail?.flushes.push(this.client.flushDraftWrites());
    };
    window.addEventListener(FLUSH_PENDING_SAVES_EVENT, flushDraft);
    effect(() => {
      const account = this.auth.user()?.id ?? null;
      if (account === this.previousAccount) return;
      this.previousAccount = account;
      this.text.setValue('', { emitEvent: false });
      this.attachments.set([]);
      this.queuedMessages.set([]);
      this.insertBeforeId.set(null);
      this.sceneId.set('');
      this.speakerId.set('');
      this.speakerPickerOpen.set(false);
      this.panel.set('none');
      this.selectSheetField(null);
      this.sheetFields.set([]);
      this.sheetSources.set([]);
      this.sheetCharacterId.set(null);
      this.npcEdit.set(null);
      this.editingDraftId.set(null);
      this.editingMessageId.set(null);
      this.pending = null;
      this.requestedStory.set(null);
      this.restoredDraftStoryId = null;
    });
    this.text.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((text) => { this.rememberDraft(text); this.resizeComposer(); });
    this.rollForm.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.rollRevision.update((value) => value + 1));
    this.freeRollForm.valueChanges.pipe(takeUntilDestroyed())
      .subscribe(() => this.rollRevision.update(value => value + 1));
    effect((onCleanup) => {
      const root = this.timeline()?.nativeElement;
      if (!root) return;
      this.zone.runOutsideAngular(() =>
        root.addEventListener('scroll', this.timelineScrollListener, {
          passive: true,
        }),
      );
      onCleanup(() =>
        root.removeEventListener('scroll', this.timelineScrollListener),
      );
    });
    effect(() => {
      const target = this.navigation.target();
      if (!target) {
        const id = this.client.current()?.story.id;
        if (id && !this.requestedStory()) {
          this.requestedStory.set(id);
          this.restoreDraft(id);
        }
        return;
      }
      this.assetRoute.set(target.assetId);
      this.inviteToken.set(target.token);
      if (this.requestedStory() !== target.id) {
        this.rememberDraft(this.text.value);
        this.requestedStory.set(target.id);
        this.restoredDraftStoryId = null;
        if (target.id) {
          if (this.client.current()?.story.id === target.id && this.client.drafts.has(target.id)) this.restoreDraft(target.id);
          void this.open(target.id, target.sceneId);
        }
      } else if (
        target.id &&
        target.sceneId &&
        target.sceneId !== this.sceneId()
      ) {
        void this.browseScene(target.sceneId);
      } else if (
        target.id &&
        !target.sceneId &&
        this.client.scope() &&
        this.client.current()?.story.id === target.id
      ) {
        void this.latest();
      }
    });
    effect(() => {
      const actions = this.rollActions();
      if (
        !actions.some(
          (action) => action.id === this.rollForm.controls.actionId.value,
        )
      )
        if (this.rollSpeaker()?.kind !== 'character' || this.rollForm.controls.actionId.value !== 'no-skill')
          this.rollForm.controls.actionId.setValue(actions[0]?.id ?? '');
    });
    effect(() => {
      const messages = this.client.messages();
      const storyId = this.client.current()?.story.id ?? null;
      const root = this.timeline()?.nativeElement ?? null;
      const firstMessageId = messages[0]?.id ?? null;
      const latestMessageId = messages.at(-1)?.id ?? null;
      const changed =
        storyId !== this.lastTimelineStoryId ||
        firstMessageId !== this.lastTimelineFirstMessageId ||
        latestMessageId !== this.lastTimelineMessageId ||
        messages.length !== this.lastTimelineMessageCount;
      const newLatestMessage =
        storyId !== null &&
        storyId === this.lastTimelineStoryId &&
        latestMessageId !== null &&
        latestMessageId !== this.lastTimelineMessageId;
      this.lastTimelineStoryId = storyId;
      this.lastTimelineFirstMessageId = firstMessageId;
      this.lastTimelineMessageId = latestMessageId;
      this.lastTimelineMessageCount = messages.length;
      if (!this.active()) {
        this.stopObservingMessages();
        this.client.heartbeat(false);
        return;
      }
      const needsObservation = root !== null && this.readObserver === null;
      if (!changed && root === this.lastTimelineRoot && !needsObservation) return;
      this.lastTimelineRoot = root;
      const follow =
        newLatestMessage &&
        this.atEnd() &&
        this.client.viewingLatest() &&
        !this.client.scope();
      this.scheduleTimelineUpdate(follow);
    });
    const heartbeat = setInterval(
      () =>
        this.client.heartbeat(
          this.active() &&
            Boolean(this.timeline()) &&
            document.visibilityState === 'visible' &&
            this.atEnd() &&
            this.client.viewingLatest() &&
            !this.client.scope(),
        ),
      5000,
    );
    this.destroy.onDestroy(() => {
      window.removeEventListener(FLUSH_PENDING_SAVES_EVENT, flushDraft);
      clearInterval(heartbeat);
      this.stopObservingMessages();
      this.releaseBackground?.();
      if (this.timelineFrame !== null) cancelAnimationFrame(this.timelineFrame);
      if (this.messageScrollFrame !== null) cancelAnimationFrame(this.messageScrollFrame);
      if (this.readTimer) clearTimeout(this.readTimer);
      this.client.heartbeat(false);
      this.rememberDraft(this.text.value);
    });
  }
  ngAfterViewInit(): void {
    this.observeMessages();
  }
  closePanel(): void {
    const rollWasOpen = this.panel() === 'roll';
    if (this.panel() === 'sheet-field') this.selectSheetField(null);
    this.panel.set('none');
    if (rollWasOpen && this.storyRollTrigger?.isConnected) this.storyRollTrigger.focus();
  }
  openRoll(speakerId: string | null, target: EventTarget | null): void {
    if (speakerId !== this.rollSpeakerId()) {
      this.rollForm.reset();
      this.rollCustomFormula.set(null);
    }
    this.rollSpeakerId.set(speakerId);
    this.storyRollTrigger = target instanceof HTMLElement ? (target.querySelector('button') ?? target) : null;
    this.panel.set('roll');
  }
  private async open(id: string, preferredSceneId: string | null = null): Promise<void> {
    if (this.client.current()?.story.id !== id && this.panel() === 'sheet-field') this.closePanel();
    this.cancelMessageEdit();
    await this.client.initialize();
    if (this.destroy.destroyed || this.requestedStory() !== id) return;
    if (this.restoredDraftStoryId !== id) this.restoreDraft(id);
    await this.client.open(id);
    if (this.destroy.destroyed || this.requestedStory() !== id) return;
    if (!this.sceneId()) this.sceneId.set(this.client.current()?.scenes.at(-1)?.id || '');
    const openScene = Boolean(preferredSceneId && this.client.current()?.scenes.some((scene) => scene.id === preferredSceneId));
    if (openScene && preferredSceneId) {
      this.sceneId.set(preferredSceneId);
      await this.client.scene(preferredSceneId);
    }
    this.pending = null;
    this.error.set('');
    this.atEnd.set(true);
    this.scheduleTimelineUpdate(true, openScene);
  }
  private restoreDraft(id: string): void {
    const stored = this.client.drafts.get(id),
      draft = stored?.accountId === this.auth.user()?.id ? stored : null,
      scenes = this.client.current()?.story.id === id ? this.client.current()?.scenes ?? [] : [];
    this.sceneId.set(draft?.sceneId || scenes.at(-1)?.id || '');
    this.speakerId.set(draft?.speakerId || '');
    this.text.setValue(draft?.text || '', { emitEvent: false });
    this.resizeComposer();
    this.attachments.set(
      draft?.attachments?.map((attachment) => ({ ...attachment })) ?? [],
    );
    this.queuedMessages.set(draft?.queuedMessages ?? []);
    this.insertBeforeId.set(draft?.insertBeforeId ?? null);
    this.editingDraftId.set(draft?.editingDraftId ?? null);
    this.draftEditOrigin = draft?.draftEditOrigin ?? null;
    this.restoredDraftStoryId = id;
  }
  private rememberDraft(text: string): void {
    const id = this.requestedStory(),
      accountId = this.auth.user()?.id;
    if (id && this.restoredDraftStoryId === id && accountId && accountId === this.previousAccount)
      this.client.saveDraft(id, {
        accountId,
        text,
        sceneId: this.sceneId(),
        speakerId: this.speakerId(),
        queuedMessages: this.queuedMessages(),
        editingDraftId: this.editingDraftId(),
        insertBeforeId: this.insertBeforeId(),
        draftEditOrigin: this.draftEditOrigin,
        attachments: this.attachments().map((attachment) => ({ ...attachment })),
      });
  }
  async acceptInvite(): Promise<void> {
    await this.act(async () => {
      const result = await this.client.api.post<{ storyId: string }>(
        'story-invites/accept',
        { token: this.inviteToken() },
      );
      this.inviteToken.set(null);
      await this.client.refreshList();
      await this.router.navigate(['/stories', result.storyId], {
        replaceUrl: true,
      });
    });
  }
  async addScene(rename = false): Promise<void> {
    await this.act(async () => {
      this.client.requireOnline();
      const id = this.client.current()!.story.id;
      const scene = rename
        ? await this.client.api.renameScene(
            id,
            this.sceneId(),
            this.sceneTitle.value,
            crypto.randomUUID(),
          )
        : await this.client.api.scene(
            id,
            this.sceneTitle.value,
            crypto.randomUUID(),
          );
      this.sceneId.set(scene.id);
      this.sceneTitle.setValue('');
      await this.client.refreshCurrent();
      this.updateSceneRoute(scene.id);
      await this.client.scene(scene.id);
      this.atEnd.set(true);
      this.scheduleTimelineUpdate(false, true);
      this.panel.set('none');
    });
  }
  selectScene(id: string): void {
    if (this.panel() === 'sheet-field' && this.sceneId() !== id) this.closePanel();
    this.sceneId.set(id);
    if (
      !this.visibleSpeakers().some((speaker) => speaker.id === this.speakerId())
    )
      this.speakerId.set('');
    this.rememberDraft(this.text.value);
    this.updateSceneRoute(id);
  }
  selectComposerScene(id: string): void {
    this.selectScene(id);
    if (this.client.scope()) void this.client.latest();
  }
  chooseSpeaker(id: string): void {
    this.speakerId.set(id);
    this.speakerPickerOpen.set(false);
    this.rememberDraft(this.text.value);
  }
  moveQueuedMessage(id: string, destination: number): void {
    if (this.sending() || this.hasPending()) return;
    const lines = [...this.queuedMessages()];
    const index = lines.findIndex(line => line.id === id);
    if (index < 0 || destination < 0 || destination >= lines.length || destination === index) return;
    moveItemInArray(lines, index, destination);
    this.queuedMessages.set(lines);
    this.queueAnnouncement.set('Fala movida para a posição ' + (destination + 1) + ' de ' + lines.length);
    this.rememberDraft(this.text.value);
  }

  selectInsertion(id: string | null): void {
    if (this.sending() || this.hasPending() || this.editingDraftId()) return;
    this.insertBeforeId.set(id);
    this.rememberDraft(this.text.value);
    this.composer()?.nativeElement.focus();
  }

  editQueuedMessage(id: string): void {
    if (this.sending() || this.hasPending()) return;
    if (this.hasComposerMessage() && this.editingDraftId() !== id) {
      this.fail(new Error('Adicione ou descarte a fala atual antes de editar outra.'));
      return;
    }
    const draft = this.queuedMessages().find((message) => message.id === id);
    if (!draft) return;
    if (!this.editingDraftId())
      this.draftEditOrigin = {
        sceneId: this.sceneId(),
        speakerId: this.speakerId(),
      };
    this.insertBeforeId.set(null);
    this.editingDraftId.set(id);
    this.sceneId.set(draft.sceneId);
    this.speakerId.set(draft.speakerId);
    this.text.setValue(draft.text, { emitEvent: false });
    this.attachments.set(draft.attachments.map((attachment) => ({ ...attachment })));
    this.updateSceneRoute(draft.sceneId);
    this.rememberDraft(draft.text);
  }
  cancelQueuedEdit(): void {
    if (!this.editingDraftId()) return;
    const origin = this.draftEditOrigin;
    this.editingDraftId.set(null);
    this.draftEditOrigin = null;
    this.text.setValue('', { emitEvent: false });
    this.attachments.set([]);
    if (origin) {
      this.sceneId.set(origin.sceneId);
      this.speakerId.set(origin.speakerId);
      this.updateSceneRoute(origin.sceneId);
    }
    this.rememberDraft('');
  }
  addComposerMessage(): void {
    if (this.sending() || this.hasPending()) return;
    try {
      this.stageComposerMessage();
    } catch (error) {
      this.fail(error);
    }
  }
  removeQueuedMessage(id: string): void {
    if (this.sending() || this.hasPending()) return;
    if (this.editingDraftId() === id) this.cancelQueuedEdit();
    this.dropQueuedMessage(id);
  }
  messageCount(): number {
    return (
      this.queuedMessages().length +
      Number(this.hasComposerMessage() && !this.editingDraftId())
    );
  }
  sendLabel(): string {
    if (this.sending()) return 'Enviando…';
    if (!this.queuedMessages().length) return 'Enviar';
    const count = this.messageCount();
    return `Enviar ${count} ${count === 1 ? 'fala' : 'falas'}`;
  }
  hasComposerMessage(): boolean {
    return Boolean(this.text.value.trim() || this.attachments().length);
  }
  private stageComposerMessage(): void {
    const detail = this.client.current(),
      speaker = this.selectedSpeaker(),
      sceneId = this.sceneId();
    if (!detail || !sceneId || !speaker)
      throw new Error('Escolha a cena e o locutor antes de adicionar a fala.');
    if (!this.hasComposerMessage())
      throw new Error('Escreva uma fala ou anexe uma imagem.');
    const scene = detail.scenes.find((candidate) => candidate.id === sceneId);
    const editingId = this.editingDraftId();
    const nextMessage: StoryDraftLine = {
      id: editingId ?? crypto.randomUUID(),
      sceneId,
      sceneTitle: scene?.title ?? 'Cena',
      speakerId: speaker.id,
      revisionId: speaker.revision.id,
      speakerName: speaker.revision.name,
      speakerColor: speaker.revision.color,
      text: this.text.value,
      attachments: this.attachments().map((attachment) => ({ ...attachment })),
    };
    const insertAt = this.insertionIndex();
    this.queuedMessages.update((messages) =>
      editingId
        ? messages.map((message) =>
            message.id === editingId ? nextMessage : message,
          )
        : insertAt < 0 ? [...messages, nextMessage]
        : [...messages.slice(0, insertAt), nextMessage, ...messages.slice(insertAt)],
    );
    this.insertBeforeId.set(null);
    this.editingDraftId.set(null);
    this.draftEditOrigin = null;
    this.text.setValue('', { emitEvent: false });
    this.attachments.set([]);
    this.error.set('');
    this.rememberDraft('');
  }
  private dropQueuedMessage(id: string): void {
    if (this.insertBeforeId() === id) this.insertBeforeId.set(null);
    this.queuedMessages.update((messages) =>
      messages.filter((message) => message.id !== id),
    );
    this.rememberDraft(this.text.value);
  }
  canEditMessage(message: StoryMessage): boolean {
    const userId = this.auth.user()?.id;
    return (
      !message.roll && !message.sheetField &&
      Boolean(userId) &&
      (message.authorUserId === userId ||
        this.client.current()?.story.ownerUserId === userId)
    );
  }
  startMessageEdit(message: StoryMessage): void {
    if (!this.canEditMessage(message) || !this.client.canWrite()) return;
    this.editingMessageId.set(message.id);
    this.editingMessageText.set(message.text);
  }
  cancelMessageEdit(): void {
    this.editingMessageId.set(null);
    this.editingMessageText.set('');
  }
  async saveMessageEdit(message: StoryMessage): Promise<void> {
    if (
      this.savingMessageEdit() ||
      this.editingMessageId() !== message.id ||
      !this.canEditMessage(message)
    )
      return;
    this.savingMessageEdit.set(true);
    this.error.set('');
    try {
      await this.client.editMessage(message.id, this.editingMessageText());
      this.cancelMessageEdit();
      this.notify('Mensagem atualizada e marcada como editada.');
    } catch (error) {
      this.fail(error);
    } finally {
      this.savingMessageEdit.set(false);
    }
  }
  private removeStoredQueuedMessage(
    storyId: string,
    id: string,
    accountId: string | undefined,
  ): void {
    const draft = this.client.drafts.get(storyId);
    if (!draft || !accountId || draft.accountId !== accountId) return;
    this.client.saveDraft(storyId, {
      ...draft,
      queuedMessages: draft.queuedMessages.filter((message) => message.id !== id),
    });
  }
  async browseScene(id: string): Promise<void> {
    this.selectScene(id);
    await this.client.scene(id);
    this.atEnd.set(true);
    this.scheduleTimelineUpdate(false, true);
  }
  async addSpeaker(): Promise<void> {
    await this.act(async () => {
      this.client.requireOnline();
      const portrait = this.incidentalPortrait();
      const portraitAssetId = portrait ? await this.uploadFile(portrait) : null;
      const speaker = await this.client.api.speaker(
        this.client.current()!.story.id,
        {
          version: 1,
          operationId: crypto.randomUUID(),
          sceneId: this.sceneId(),
          kind: 'incidental',
          name: this.speakerName.value,
          color: this.speakerColor.value,
          portraitAssetId,
          mechanics: null,
        },
      );
      await this.client.refreshCurrent();
      this.speakerId.set(speaker.id);
      this.speakerName.setValue('');
      this.notify('Locutor criado somente para esta cena.');
      this.incidentalPortrait.set(null);
    });
  }
  async library(): Promise<void> {
    this.speakerPickerOpen.set(false);
    await this.act(async () => {
      this.sources.set(await this.sharing.sources());
      this.sourceSearch.set('');
      this.panel.set('share');
    });
  }
  chooseSource(source: StorySharingSource): void {
    try {
      const preview = this.sharing.preview(source);
      this.sharePreview.set(preview);
      this.sourceName.setValue(source.name);
      this.sourceColor.setValue(preview.color);
      this.existingSpeakerId.setValue('');
      this.sharedActions.set(
        new Set(
          preview.mechanics?.kind === 'character'
            ? preview.mechanics.actions.map((action) => action.id)
            : [],
        ),
      );
    } catch (error) {
      this.fail(error);
    }
  }
  toggleAction(id: string, checked: boolean): void {
    this.sharedActions.update((previous) => {
      const next = new Set(previous);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }
  async publish(): Promise<void> {
    const preview = this.sharePreview();
    if (!preview) return;
    await this.act(async () => {
      const speaker = await this.sharing.publish(
        preview,
        this.sourceName.value,
        this.sourceColor.value,
        this.sharePortrait(),
        [...this.sharedActions()],
        this.sceneId() || null,
        this.existingSpeakerId.value || undefined,
      );
      this.speakerId.set(speaker.id);
      this.panel.set('none');
      this.sharePreview.set(null);
      this.notify(
        'Locutor disponibilizado. A origem permanece independente.',
      );
    });
  }
  async reloadSpeaker(speaker: StorySpeaker): Promise<void> {
    await this.act(async () => {
      const storyId = this.client.current()!.story.id;
      const stored = localStorage.getItem(`story-source:${storyId}:${speaker.id}`);
      const legacyId = localStorage.getItem(`story-sheet:${storyId}:${speaker.id}`);
      const source = stored ? JSON.parse(stored) as StorySharingSource : legacyId ? { id: legacyId, kind: 'character' as const, name: speaker.revision.name } : null;
      if (!source) throw new Error('A origem local não está vinculada. Disponibilize novamente este locutor pela biblioteca para criar o vínculo.');
      await this.sharing.sources();
      const preview = this.sharing.preview(source);
      const actions = speaker.revision.mechanics?.kind === 'character' ? speaker.revision.mechanics.actions.map(action => action.id) : [];
      await this.sharing.publish(preview, speaker.revision.name, speaker.revision.color, !!speaker.revision.portraitAssetId, actions, speaker.sceneId, speaker.id);
      this.notify('Locutor atualizado. As mensagens anteriores preservam a revisão original.');
    });
  }
  async removeSpeaker(speaker: StorySpeaker): Promise<void> {
    await this.act(async () => {
      await this.client.api.removeSpeaker(this.client.current()!.story.id, speaker.id);
      await this.client.refreshCurrent();
      if (this.speakerId() === speaker.id) this.speakerId.set('');
      this.removingSpeakerId.set('');
      this.notify('Locutor removido. As mensagens anteriores foram preservadas.');
    });
  }
  openAttachments(): void {
    const storyId = this.client.current()?.story.id;
    const attachmentSlots = 4 - this.attachments().length;
    if (!storyId || !this.client.canWrite() || this.sending() || this.hasPending() || attachmentSlots <= 0) return;
    const dialog = this.dialog.open<File[]>(ImageUploaderComponent, {
      data: { attachmentSlots },
      panelClass: 'screen-dialog',
      width: '30rem',
      maxWidth: '95vw',
      ariaLabel: 'Anexar imagens',
    });
    const unregister = this.destroy.onDestroy(() => dialog.close());
    dialog.closed.subscribe(files => {
      unregister();
      if (!files?.length || this.client.current()?.story.id !== storyId ||
          !this.client.canWrite() || this.sending() || this.hasPending()) return;
      this.addAttachments(files);
    });
  }

  private addAttachments(files: File[]): void {
    this.attachments.update((previous) => [
      ...previous,
      ...files.map((file) => ({
        id: crypto.randomUUID(),
        file,
        uploaded: false,
      })),
    ]);
    this.rememberDraft(this.text.value);
  }
  removeAttachment(id: string): void {
    this.attachments.update((files) => files.filter((file) => file.id !== id));
    this.rememberDraft(this.text.value);
  }
  async send(roll = false, retry = false): Promise<void> {
    if (this.sending()) return;
    this.sending.set(true);
    this.error.set('');
    let lastSentMessageId: string | null = null;
    try {
      this.client.requireOnline();
      if (this.pending && !retry)
        throw new Error('Verifique ou reenvie a mensagem pendente primeiro.');
      const detail = this.client.current();
      if (!detail) throw new Error('Abra uma História.');
      const accountId = this.auth.user()?.id;
      if (roll) {
        if (!retry) {
          if (!this.sceneId()) throw new Error('Escolha a cena antes de rolar.');
          const speaker = this.rollSpeaker();
          if (!this.rollSpeakerId()) {
            if (!this.validFreeRoll()) throw new Error('Informe um nome e uma fórmula válida.');
            const values = this.freeRollForm.getRawValue();
            this.pending = { roll: true, input: { version: 1, operationId: crypto.randomUUID(), sceneId: this.sceneId(), kind: 'free', name: values.name.trim(), formula: values.formula.trim() } };
          } else {
            if (!speaker) throw new Error('Locutor indisponível nesta cena.');
            const values = this.rollForm.getRawValue();
            const customFormula = this.rollCustomFormula();
            if (!this.validCharacterFormula()) throw new Error('Informe uma fórmula válida.');
            this.pending = {
              roll: true,
              input: {
                version: 1,
                operationId: crypto.randomUUID(),
                sceneId: this.sceneId(),
                speakerId: speaker.id,
                revisionId: speaker.revision.id,
                kind: values.kind,
                actionId: values.actionId,
                manualModifier: values.manualModifier,
                target: values.target,
                competenceId: values.competenceId || null,
                targetSpeakerId: values.targetSpeakerId || null,
                relatedRollMessageId: values.relatedRollMessageId || null,
                conditionImpacts: this.conditionImpacts(),
                ...(speaker.kind === 'character' ? {
                  bonusSource: values.bonusSource,
                  perceptionId: values.bonusSource === 'perception' ? values.perceptionId || null : null,
                  ...(customFormula === null ? {} : { customFormula: customFormula.trim() }),
                } : {}),
              },
            };
          }
        }
        if (!this.pending) return;
        const pending = this.pending;
        const message = await this.client.send(pending.input, pending.roll);
        if (
          this.client.current()?.story.id !== detail.story.id ||
          this.pending !== pending
        )
          return;
        this.pending = null;
        this.panel.set('none');
        this.scrollToMessage(message.id);
        return;
      }

      if (this.insertBeforeId() && !this.hasComposerMessage())
        throw new Error('Escreva a nova fala ou cancele a inserção antes de enviar.');
      if (this.editingDraftId() && !this.hasComposerMessage())
        throw new Error('A fala editada não pode ficar vazia.');
      if (!retry && this.hasComposerMessage()) this.stageComposerMessage();
      if (retry) {
        const pending = this.pending;
        if (!pending || pending.roll)
          throw new Error('Não há uma mensagem pendente para reenviar.');
        const message = await this.client.send(pending.input, false);
        if (
          this.client.current()?.story.id !== detail.story.id ||
          this.auth.user()?.id !== accountId ||
          this.pending !== pending
        ) {
          if (pending.draftId)
            this.removeStoredQueuedMessage(
              detail.story.id,
              pending.draftId,
              accountId,
            );
          return;
        }
        this.pending = null;
        if (pending.draftId) this.dropQueuedMessage(pending.draftId);
        lastSentMessageId = message.id;
      }

      if (!this.queuedMessages().length && !lastSentMessageId)
        throw new Error('Escreva uma fala ou adicione uma imagem.');

      while (this.queuedMessages().length) {
        const draft = this.queuedMessages()[0]!;
        let pending = this.pending;
        if (!pending) {
          const assetIds = await this.uploadAttachments(
            detail.story.id,
            draft.attachments,
          );
          if (
            this.client.current()?.story.id !== detail.story.id ||
            this.auth.user()?.id !== accountId
          )
            throw new Error(
              'A História ou a conta mudou durante o envio. Revise a sequência antes de continuar.',
            );
          pending = {
            roll: false,
            draftId: draft.id,
            input: {
              version: 1,
              operationId: crypto.randomUUID(),
              sceneId: draft.sceneId,
              speakerId: draft.speakerId,
              revisionId: draft.revisionId,
              text: draft.text,
              assetIds,
              ...(draft.attachments.some(attachment => attachment.useAsBackground) ? {
                backgroundAssetIds: draft.attachments.filter(attachment => attachment.useAsBackground)
                  .map(attachment => attachment.id),
              } : {}),
            },
          };
          this.pending = pending;
        }
        if (pending.roll)
          throw new Error('Resolva a rolagem pendente antes de enviar as falas.');
        const message = await this.client.send(pending.input, false);
        if (
          this.client.current()?.story.id !== detail.story.id ||
          this.auth.user()?.id !== accountId ||
          this.pending !== pending
        ) {
          this.removeStoredQueuedMessage(
            detail.story.id,
            pending.draftId ?? draft.id,
            accountId,
          );
          return;
        }
        this.pending = null;
        this.dropQueuedMessage(pending.draftId ?? draft.id);
        lastSentMessageId = message.id;
      }

      this.text.setValue('', { emitEvent: false });
      this.attachments.set([]);
      this.client.deleteDraft(detail.story.id, accountId);
      this.panel.set('none');
      if (lastSentMessageId) this.scrollToMessage(lastSentMessageId);
    } catch (error) {
      if (
        error instanceof HttpErrorResponse &&
        error.status >= 400 &&
        error.status < 500
      )
        this.pending = null;
      this.fail(error);
      if (lastSentMessageId) this.scrollToMessage(lastSentMessageId);
    } finally {
      this.sending.set(false);
    }
  }
  private async uploadAttachments(
    storyId: string,
    attachments: StoryDraftAttachment[],
  ): Promise<string[]> {
    for (const attachment of attachments) {
      if (attachment.uploaded) continue;
      const bytes = await attachment.file.arrayBuffer(),
        digest = await crypto.subtle.digest('SHA-256', bytes);
      const sha256 = [...new Uint8Array(digest)]
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('');
      await this.client.api.reserve(storyId, {
        id: attachment.id,
        name: attachment.file.name,
        mimeType: attachment.file.type,
        sizeBytes: attachment.file.size,
        sha256,
      });
      await this.client.api.upload(
        storyId,
        attachment.id,
        bytes,
        attachment.file.type,
      );
      attachment.uploaded = true;
    }
    return attachments.map((attachment) => attachment.id);
  }
  retryPending(): void {
    void this.send(this.pending?.roll ?? false, true);
  }
  hasPending(): boolean {
    return Boolean(this.pending);
  }
  async checkPending(): Promise<void> {
    const pending = this.pending;
    await this.client.reconcile();
    if (
      !this.client.uncertain().includes(this.pending?.input.operationId ?? '')
    ) {
      if (
        pending &&
        !pending.roll &&
        this.client
          .messages()
          .some((message) => message.operationId === pending.input.operationId)
      ) {
        if (pending.draftId) this.dropQueuedMessage(pending.draftId);
        else {
          if (this.text.value === (pending.input as StoryMessageInput).text)
            this.text.setValue('');
          this.attachments.set([]);
        }
      }
      this.pending = null;
    }
  }
  format(mark: string): void {
    const input = this.composer()?.nativeElement,
      start = input?.selectionStart ?? this.text.value.length,
      end = input?.selectionEnd ?? start;
    const selection = this.text.value.slice(start, end);
    this.text.setValue(
      this.text.value.slice(0, start) +
        (mark === '>'
          ? '> ' + selection.replaceAll('\n', '\n> ')
          : mark + selection + mark) +
        this.text.value.slice(end),
    );
    queueMicrotask(() => {
      input?.focus();
      input?.setSelectionRange(
        start + mark.length,
        start + mark.length + selection.length,
      );
    });
  }
  applyTextColor(): void {
    const input = this.composer()?.nativeElement;
    const start = input?.selectionStart ?? this.text.value.length;
    const end = input?.selectionEnd ?? start;
    const selected = this.text.value.slice(start, end);
    const open = `[color=${this.textColor()}]`;
    const close = '[/color]';
    const colored = selected.split('\n').map((line) => open + line + close).join('\n');
    this.text.setValue(this.text.value.slice(0, start) + colored + this.text.value.slice(end));
    queueMicrotask(() => {
      input?.focus();
      input?.setSelectionRange(start + open.length, selected.includes('\n') ? start + colored.length : start + open.length + selected.length);
    });
  }
  chooseTextColor(color: string): void {
    if (!/^#[0-9a-f]{6}$/i.test(color)) return;
    this.textColor.set(color);
    this.colorPickerOpen.set(false);
    this.applyTextColor();
  }
  readValue(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
  readChecked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }
  portraitFile(event: Event): void {
    const input = event.target as HTMLInputElement,
      file = input.files?.[0];
    input.value = '';
    if (
      file &&
      ['image/png', 'image/jpeg', 'image/webp'].includes(file.type) &&
      file.size <= 10 * 1024 * 1024
    )
      this.incidentalPortrait.set(file);
    else this.reportError('Use um retrato PNG, JPEG ou WebP de até 10 MiB.');
  }
  keyboardSend(event: Event): void {
    event.preventDefault();
    void this.send();
  }
  async download(): Promise<void> {
    await this.act(async () => {
      const blob = await this.client.export(),
        url = URL.createObjectURL(blob),
        link = document.createElement('a');
      link.href = url;
      link.download = `${
        this.client
          .current()
          ?.story.title.replace(/[^\p{L}\p{N} _-]/gu, '')
          .slice(0, 80) || 'historia'
      }.md`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }
  async participants(): Promise<void> {
    await this.act(async () => {
      this.members.set(
        await this.client.api.get(
          `stories/${this.client.current()!.story.id}/members`,
        ),
      );
      this.panel.set('members');
    });
  }
  async invite(): Promise<void> {
    await this.act(async () => {
      const result = await this.client.api.post<{ token: string }>(
        `stories/${this.client.current()!.story.id}/invites`,
        {},
      );
      const origin =
        location.protocol === 'lorekit:'
          ? 'https://app.lorekit.online/'
          : `${location.origin}${location.pathname}`;
      this.inviteLink.set(`${origin}#/stories/invite/${result.token}`);
      this.panel.set('members');
    });
  }
  async removeMember(userId: string): Promise<void> {
    await this.act(async () => {
      await this.client.api.remove(
        `stories/${this.client.current()!.story.id}/members/${userId}`,
      );
      await this.participants();
    });
  }
  async savePreferences(sound: boolean, external: boolean): Promise<void> {
    await this.act(async () => {
      await this.client.api.preferences(
        this.client.current()!.story.id,
        sound,
        external,
      );
      await this.client.refreshCurrent();
      await this.client.refreshList();
    });
  }
  resizeComposer(): void {
    const textarea = this.composer()?.nativeElement;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight}px`;
  }
  toggleComposer(): void {
    this.composerExpanded.update((expanded) => !expanded);
    requestAnimationFrame(() => this.resizeComposer());
  }
  private updateBackground(): void {
    const root = this.timeline()?.nativeElement;
    const storyId = this.client.current()?.story.id;
    if (!root || !storyId) return;
    const rect = root.getBoundingClientRect();
    const threshold = this.atEnd() ? rect.bottom : rect.top + root.clientHeight * 0.5;
    let assetId = '';
    root.querySelectorAll<HTMLElement>('[data-background-marker]').forEach((marker) => {
      if (marker.getBoundingClientRect().top <= threshold) assetId = marker.dataset['backgroundMarker'] ?? '';
    });
    const key = assetId ? `${storyId}:${assetId}` : '';
    if (key === this.backgroundKey) return;
    this.backgroundKey = key;
    this.releaseBackground?.();
    this.releaseBackground = null;
    this.zone.run(() => this.backgroundUrl.set(null));
    if (!assetId) return;
    this.releaseBackground = this.client.retainImage(storyId, assetId);
    void this.client.imageUrl(storyId, assetId).then((url) => {
      if (this.backgroundKey === key) this.zone.run(() => this.backgroundUrl.set(url));
    }).catch(() => undefined);
  }
  onScroll(): void {
    const element = this.timeline()?.nativeElement;
    if (element) {
      const atEnd =
        element.scrollHeight - element.scrollTop - element.clientHeight < 32;
      if (atEnd !== this.atEnd()) this.zone.run(() => this.atEnd.set(atEnd));
      this.updateBackground();
      const visible =
        atEnd &&
        this.active() &&
        document.visibilityState === 'visible' &&
        this.client.viewingLatest() &&
        !this.client.scope();
      if (visible !== this.lastScrollPresence) {
        this.lastScrollPresence = visible;
        this.client.heartbeat(visible);
      }
    }
  }
  async loadOlder(): Promise<void> {
    // Chromium's native scroll anchoring preserves the reader's position when
    // older messages are prepended to the timeline.
    await this.client.older();
  }
  async latest(): Promise<void> {
    await this.client.latest();
    this.atEnd.set(true);
    this.scheduleTimelineUpdate(true);
  }
  nameColor(color: string): string {
    let channels = [1, 3, 5].map((index) =>
      parseInt(color.slice(index, index + 2), 16),
    );
    for (let attempt = 0; attempt < 8; attempt++) {
      const luminance = channels.map((channel) => {
        const value = channel / 255;
        return value <= 0.04045
          ? value / 12.92
          : ((value + 0.055) / 1.055) ** 2.4;
      });
      if (
        (0.2126 * luminance[0] +
          0.7152 * luminance[1] +
          0.0722 * luminance[2] +
          0.05) /
          0.053 >=
        4.5
      )
        break;
      channels = channels.map((channel) =>
        Math.round(channel + (255 - channel) * 0.25),
      );
    }
    return `rgb(${channels.join(',')})`;
  }
  private conditionImpacts(): ConditionImpact[] {
    const values = this.rollForm.getRawValue();
    if (values.conditionType === 'none') return [];
    return [
      {
        key: 'context',
        label: values.conditionLabel || 'Condição contextual',
        type: values.conditionType,
        value:
          values.conditionType === 'disadvantage' ? 0 : values.conditionValue,
        displayValue:
          values.conditionType === 'disadvantage'
            ? 'Desvantagem'
            : values.conditionType === 'minus-dice'
              ? `-${values.conditionValue}d10`
              : String(values.conditionValue),
      },
    ];
  }
  private async uploadFile(file: File): Promise<string> {
    const storyId = this.client.current()!.story.id,
      id = crypto.randomUUID(),
      bytes = await file.arrayBuffer();
    const sha256 = [
      ...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    ]
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
    await this.client.api.reserve(storyId, {
      id,
      name: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      sha256,
    });
    await this.client.api.upload(storyId, id, bytes, file.type);
    return id;
  }
  private observeMessages(): void {
    const root = this.timeline()?.nativeElement;
    if (!root || !this.active()) {
      this.stopObservingMessages();
      return;
    }
    if (root !== this.readObserverRoot) {
      this.stopObservingMessages();
      this.readObserverRoot = root;
      this.readObserver = new IntersectionObserver(
        (entries) => {
          if (!this.active() || document.visibilityState !== 'visible') return;
          for (const entry of entries)
            if (entry.isIntersecting) {
              const seq = (entry.target as HTMLElement).dataset['sequence'];
              if (seq) this.seen.add(seq);
            }
          if (!this.readTimer && this.seen.size)
            this.readTimer = setTimeout(() => {
              const sequences = [...this.seen];
              this.seen.clear();
              this.readTimer = null;
              void this.client.markRead(sequences).catch(() => undefined);
            }, 1000);
        },
        { root, threshold: 0.01 },
      );
    }
    root.querySelectorAll('[data-sequence]').forEach((element) => {
      if (this.observedMessages.has(element)) return;
      this.observedMessages.add(element);
      this.readObserver?.observe(element);
    });
  }
  private stopObservingMessages(): void {
    this.readObserver?.disconnect();
    this.readObserver = null;
    this.readObserverRoot = null;
    this.observedMessages = new WeakSet<Element>();
  }
  private scrollToEnd(): void {
    const element = this.timeline()?.nativeElement;
    if (element) {
      element.scrollTop = element.scrollHeight;
      this.atEnd.set(true);
    }
  }
  private scheduleTimelineUpdate(follow: boolean, forceEnd = false): void {
    this.timelineFollow ||= follow;
    this.timelineForceEnd ||= forceEnd;
    if (this.timelineFrame !== null) return;
    this.timelineFrame = requestAnimationFrame(() => {
      this.timelineFrame = null;
      const shouldFollow = this.timelineFollow;
      const shouldForceEnd = this.timelineForceEnd;
      this.timelineFollow = false;
      this.timelineForceEnd = false;
      if (!this.active()) return;
      this.observeMessages();
      if (shouldForceEnd || (
        shouldFollow &&
        this.atEnd() &&
        this.client.viewingLatest() &&
        !this.client.scope()
      ))
        this.scrollToEnd();
      this.updateBackground();
      this.resizeComposer();
    });
  }
  private scrollToMessage(id: string): void {
    if (this.messageScrollFrame !== null) cancelAnimationFrame(this.messageScrollFrame);
    this.messageScrollFrame = requestAnimationFrame(() => {
      this.messageScrollFrame = null;
      const root = this.timeline()?.nativeElement;
      const message = root?.querySelector<HTMLElement>(`[data-message-id="${id}"]`);
      if (!root || !message) return;
      const rootRect = root.getBoundingClientRect();
      const messageRect = message.getBoundingClientRect();
      if (messageRect.bottom > rootRect.bottom)
        root.scrollTop += messageRect.bottom - rootRect.bottom;
      else if (messageRect.top < rootRect.top)
        root.scrollTop -= rootRect.top - messageRect.top;
    });
  }
  private updateSceneRoute(id: string): void {
    const storyId = this.client.current()?.story.id;
    if (!storyId) return;
    const target = this.navigation.target();
    if (target?.id === storyId && target.sceneId === (id || null)) return;
    void this.router.navigate(['/stories', storyId], {
      queryParams: { scene: id || null },
      replaceUrl: true,
    });
  }
  private async act(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await action();
    } catch (error) {
      this.fail(error);
    } finally {
      this.busy.set(false);
    }
  }
  private fail(error: unknown): void {
    this.reportError(
      error instanceof HttpErrorResponse
        ? error.error?.message ||
            'Não foi possível concluir. Verifique a conexão.'
        : error instanceof Error
          ? error.message
          : 'Não foi possível concluir.',
    );
  }
}
