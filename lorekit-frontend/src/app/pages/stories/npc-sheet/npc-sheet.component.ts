import { Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { FormsModule } from '@angular/forms';
import {
  buildNpcRoll,
  buildRollFormula,
  calculateNpc,
  npcRollActions,
  NPC_ATTRIBUTES,
  NPC_DAMAGE,
  validateSheet,
  StoryNpcSheet,
  SheetEntry,
  StorySpeaker,
} from '@lorekit/ironpaw';
import { ButtonComponent } from '../../../components/button/button.component';
import { IconButtonComponent } from '../../../components/icon-button/icon-button.component';
import { StoryApiService } from '../../../services/story-api.service';
import { AuthService } from '../../../services/auth.service';
import { StoryImageComponent } from '../story-image/story-image.component';

export interface SheetContext {
  sheet: StoryNpcSheet;
  speaker?: StorySpeaker;
  sceneId?: string;
  sequence?: () => string | undefined;
}

@Component({
  selector: 'app-npc-sheet',
  imports: [FormsModule, ButtonComponent, IconButtonComponent, StoryImageComponent],
  templateUrl: './npc-sheet.component.html',
  styleUrl: './npc-sheet.component.css',
})
export class NpcSheetComponent {
  readonly context = inject<SheetContext>(DIALOG_DATA);
  readonly dialog = inject(DialogRef);
  readonly api = inject(StoryApiService);
  readonly auth = inject(AuthService);
  readonly user = this.auth.user()?.id;
  readonly destroy = inject(DestroyRef);
  sheet = structuredClone(this.context.sheet);
  get data() {
    return this.sheet.data;
  }
  get def() {
    return this.data.definition;
  }
  get editing() {
    return this.sheet.editable && !this.preview;
  }
  readonly tabs = ['Visão geral', 'Ações', 'Inventário', 'Narrativa'];
  readonly attributes = NPC_ATTRIBUTES;
  readonly damage = NPC_DAMAGE;
  readonly groups = ['actions', 'signatures'] as const;
  readonly labels = { actions: 'Ações', signatures: 'Assinaturas' };
  readonly kinds: SheetEntry['kind'][] = ['Item', 'Equipamento', 'Moeda', 'Recurso', 'Condição'];
  readonly vitals = [
    ['current', 'Vida'],
    ['maximum', 'Vida máxima'],
    ['resistance', 'Resistência'],
    ['maxResistance', 'Resistência máxima'],
  ] as const;
  readonly stats = [
    ['threatLevel', 'Nível de ameaça'],
    ['lifeAdjustment', 'Ajuste de vida'],
    ['resistanceAdjustment', 'Ajuste de resistência'],
  ] as const;
  readonly traits = [
    ['concept', 'Conceito'],
    ['protection', 'Proteção'],
    ['resistances', 'Resistências'],
    ['weaknesses', 'Fraquezas'],
    ['notes', 'Anotações'],
  ] as const;
  readonly narrative = [
    ['description', 'Descrição física'],
    ['personality', 'Personalidade'],
    ['motivation', 'Motivações'],
    ['secrets', 'Segredos'],
  ] as const;
  readonly actionFields = [
    ['description', 'Descrição'],
    ['target', 'Alvo'],
    ['resistance', 'Resistência'],
    ['usage', 'Uso'],
    ['cost', 'Custo'],
    ['cooldown', 'Recarga'],
  ] as const;
  readonly members = signal<{ userId: string; name: string }[]>([]);
  readonly notice = signal('');
  readonly busy = signal(false);
  readonly conflict = signal<StoryNpcSheet | null>(null);
  tab = 0;
  preview = false;
  deleting = false;
  action = '';
  tag = '';
  private checking = false;
  constructor() {
    effect(() => {
      if (this.auth.user()?.id !== this.user) this.dialog.close();
    });
    if (this.sheet.owner)
      void this.api
        .get<{ userId: string; name: string }[]>('stories/' + this.sheet.storyId + '/members')
        .then((rows) => this.members.set(rows.filter((x) => x.userId !== this.user)))
        .catch(() => this.notice.set('Não foi possível consultar participantes.'));
    effect(() => {
      const sequence = this.context.sequence?.();
      if (this.context.sequence && !sequence) this.dialog.close();
      else if (sequence) void this.check();
    });
    const timer = setInterval(() => void this.check(), 4000);
    this.destroy.onDestroy(() => clearInterval(timer));
  }
  get path() {
    return 'stories/' + this.sheet.storyId + '/npc-sheets';
  }
  async check() {
    if (this.busy() || this.checking) return;
    this.checking = true;
    const version = this.sheet.version;
    try {
      const latest = (await this.api.get<StoryNpcSheet[]>(this.path)).find((x) => x.id === this.sheet.id);
      if (this.busy() || version !== this.sheet.version || this.destroy.destroyed) return;
      if (
        !latest ||
        latest.editable !== this.sheet.editable ||
        (this.context.speaker && !latest.speakers.includes(this.context.speaker.id))
      ) {
        this.dialog.close();
        return;
      }
      if (latest.version !== version) {
        if (this.sheet.editable) this.conflict.set(latest);
        else this.sheet = latest;
      }
    } catch {
      this.dialog.close();
    } finally {
      this.checking = false;
    }
  }
  reconcile(keep: boolean) {
    const latest = this.conflict();
    if (!latest) return;
    if (keep) {
      this.sheet.version = latest.version;
      this.sheet.editors = latest.editors;
    } else this.sheet = latest;
    this.conflict.set(null);
    this.notice.set('Confira os dados antes de salvar.');
  }
  shown(key: string) {
    return this.data.visible.includes(key);
  }
  toggle(key: string) {
    this.data.visible = this.shown(key)
      ? this.data.visible.filter((k) => k !== key)
      : [...this.data.visible, key];
  }
  section(keys: string[]) {
    const hide = keys.every((k) => this.shown(k));
    for (const k of keys) if (this.shown(k) === hide) this.toggle(k);
  }
  hasVisible() {
    return this.keys().some((k) => this.shown(k) || (!this.sheet.editable && k.includes(':')));
  }
  keys() {
    if (this.tab === 0)
      return [...this.vitals, ...this.stats, ...this.traits]
        .map((x) => String(x[0]))
        .concat(this.data.entries.filter((x) => x.kind === 'Condição').map((x) => 'entries:' + x.id));
    if (this.tab === 1)
      return [...this.groups, 'tags' as const].flatMap((k) => this.def[k].map((x) => k + ':' + x.id));
    if (this.tab === 2)
      return this.data.entries.filter((x) => x.kind !== 'Condição').map((x) => 'entries:' + x.id);
    return this.narrative.map((x) => String(x[0]));
  }
  remove(group: 'entries' | 'tags' | 'actions' | 'signatures', id: string) {
    const list = group === 'entries' ? this.data.entries : this.def[group];
    list.splice(
      list.findIndex((x) => x.id === id),
      1,
    );
    if (this.shown(group + ':' + id)) this.toggle(group + ':' + id);
  }
  addEntry(kind: SheetEntry['kind']) {
    this.data.entries.push({
      id: crypto.randomUUID(),
      kind,
      name: '',
      quantity: 1,
      maximum: null,
      description: '',
    });
  }
  addAction(group: 'actions' | 'signatures') {
    this.def[group].push({
      id: crypto.randomUUID(),
      name: '',
      attribute: 'BODY',
      description: '',
      target: '',
      damage: null,
      resistance: '',
      usage: '',
      cost: '',
      cooldown: '',
    });
  }
  addTag() {
    this.def.tags.push({
      id: crypto.randomUUID(),
      type: 'competence',
      name: '',
      attribute: null,
      diceModifier: 0,
      modifier: 0,
      context: '',
      description: '',
    });
  }
  get base() {
    try {
      return this.sheet.editable ? calculateNpc(this.def) : null;
    } catch {
      return null;
    }
  }
  get actions() {
    return npcRollActions(this.def);
  }
  get formula() {
    try {
      return buildRollFormula(buildNpcRoll(this.def, this.action, this.tag || null));
    } catch {
      return '';
    }
  }
  delegate(id: string) {
    const list = this.sheet.editors;
    this.sheet.editors = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  }
  async portrait(file?: File) {
    if (!file) return;
    this.busy.set(true);
    try {
      const bytes = await file.arrayBuffer(),
        id = crypto.randomUUID();
      const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (x) =>
        x.toString(16).padStart(2, '0'),
      ).join('');
      await this.api.reserve(this.sheet.storyId, {
        id,
        name: 'Retrato',
        mimeType: file.type,
        sizeBytes: bytes.byteLength,
        sha256,
      });
      await this.api.upload(this.sheet.storyId, id, bytes, file.type);
      this.data.portraitAssetId = id;
    } catch {
      this.notice.set('Não foi possível carregar o retrato.');
    } finally {
      this.busy.set(false);
    }
  }
  async submit(action: 'save' | 'delete' | 'roll') {
    if (this.busy() || !this.editing || this.conflict()) return;
    if (action === 'delete' && !this.sheet.owner) return;
    this.busy.set(true);
    const { storyId, id, version, editors } = this.sheet;
    try {
      if (action === 'roll') {
        const { speaker, sceneId } = this.context;
        if (!speaker || !sceneId || !this.formula) return;
        if (JSON.stringify(this.def) !== JSON.stringify(this.context.sheet.data.definition))
          throw Error('Salve as alterações e reabra a ficha antes de rolar.');
        await this.api.roll(storyId, {
          version: 1,
          operationId: crypto.randomUUID(),
          kind: 'test',
          sceneId,
          speakerId: speaker.id,
          revisionId: speaker.revision.id,
          actionId: this.action,
          competenceId: this.tag || null,
          manualModifier: 0,
          conditionImpacts: [],
          target: null,
          targetSpeakerId: null,
          relatedRollMessageId: null,
        });
      } else {
        await this.api.post(
          this.path + '/' + id,
          action === 'save'
            ? { action, version, editors, data: validateSheet(this.data) }
            : { action, version },
        );
      }
      this.dialog.close(true);
    } catch (e: any) {
      this.notice.set(e.error?.message || e.message || 'Não foi possível salvar.');
      if (e.status === 403 || e.status === 404) this.dialog.close();
    } finally {
      this.busy.set(false);
    }
  }
}
