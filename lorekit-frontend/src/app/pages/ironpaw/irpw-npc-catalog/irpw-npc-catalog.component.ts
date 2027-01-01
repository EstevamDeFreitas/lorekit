import { StoryApiService } from '../../../services/story-api.service';
import { StoryNpcSheet, StorySummary } from '@lorekit/ironpaw';
import { NpcSheetComponent } from '../../stories/npc-sheet/npc-sheet.component';
import { ATTRIBUTE_GROUP_ICON } from '../../../models/irpw-attributes-skills.model';
import { ConfirmService } from '../../../components/confirm-dialog/confirm-dialog.component';
import { DynamicSliderFieldComponent } from '../../../components/dynamic-slider-field/dynamic-slider-field.component';
import { SliderFieldOptions } from '../../../models/dynamicfields.model';
import {
  Injector,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  FormArray,
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Dialog } from '@angular/cdk/dialog';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  buildNpcRoll,
  calculateNpc,
  createNpcDefinition,
  NPC_ATTRIBUTES,
  NPC_DAMAGE,
  validateNpcDefinition,
  type NpcAction,
  type NpcAttribute,
  type NpcDamage,
  type NpcDefinition,
  type NpcTag,
  type NpcTagType,
} from '@lorekit/ironpaw';
import {
  IrpwNpcCatalogService,
  type IrpwCatalogNpc,
} from '../../../services/irpw-npc-catalog.service';
import { ImageService } from '../../../services/image.service';
import { ImageUploaderComponent } from '../../../components/ImageUploader/image-uploader.component';
import { NavButtonComponent } from '../../../components/nav-button/nav-button.component';
import { ButtonComponent } from '../../../components/button/button.component';
import { InputComponent } from '../../../components/input/input.component';
import { TextAreaComponent } from '../../../components/text-area/text-area.component';
import { ComboBoxComponent } from '../../../components/combo-box/combo-box.component';
import { HexColorPickerComponent } from '../../../components/hex-color-picker/hex-color-picker.component';
import { AssetUrlPipe } from '../../../pipes/asset-url.pipe';

@Component({
  selector: 'irpw-npc-catalog',
  imports: [ReactiveFormsModule, AssetUrlPipe, NavButtonComponent, ButtonComponent, InputComponent, TextAreaComponent, DynamicSliderFieldComponent, ComboBoxComponent, HexColorPickerComponent],
  templateUrl: './irpw-npc-catalog.component.html',
  styleUrl: './irpw-npc-catalog.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IrpwNpcCatalogComponent {
  private readonly injector=inject(Injector);
  private get storyApi(){return this.injector.get(StoryApiService);}
  readonly historyMode=signal(false);
  readonly stories=signal<StorySummary[]>([]);
  readonly individuals=signal<{id:string;name:string}[]>([]);
  readonly storyError=signal('');
  readonly filterStory=signal('');
  async showStories(){
    this.historyMode.set(true);
    try{
      const stories=await this.storyApi.list();
      this.stories.set(stories);
      await this.filterNpcs(stories[0]?.id??'');
    }catch{this.storyError.set('Conecte sua conta para consultar histórias.');}
  }
  async filterNpcs(id:string){
    this.filterStory.set(id);
    this.individuals.set([]);
    this.storyError.set('');
    if(!id)return;
    try{
      const rows=await this.storyApi.get<StoryNpcSheet[]>('stories/'+id+'/npc-sheets');
      if(id===this.filterStory())this.individuals.set(rows.map(x=>({id:x.id,name:x.data.name})));
    }catch{this.storyError.set('Não foi possível consultar esta história.');}
  }
  async openIndividual(id:string){
    const story=this.filterStory();
    try{
      const sheet=(await this.storyApi.get<StoryNpcSheet[]>('stories/'+story+'/npc-sheets')).find(x=>x.id===id);
      if(!sheet)throw Error();
      this.dialog.open(NpcSheetComponent,{data:{sheet},ariaLabel:'Ficha de PNJ',maxWidth:'96vw'}).closed.subscribe(()=>void this.filterNpcs(story));
    }catch{this.storyError.set('Ficha indisponível.');}
  }
  private readonly confirm = inject(ConfirmService);
  private readonly catalog = inject(IrpwNpcCatalogService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly images = inject(ImageService);
  private readonly dialog = inject(Dialog);
  readonly all = signal(this.catalog.list());
  readonly selected = signal<IrpwCatalogNpc | null>(null);
  readonly search = signal('');
  readonly editorSection = signal<'base' | 'tags' | 'actions'>('base');
  readonly selectedTag = signal(0);
  readonly selectedAction = signal<{ list: 'actions' | 'signatures'; index: number } | null>(null);
  readonly includeArchived = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly version = signal(0);
  readonly attributes = NPC_ATTRIBUTES;
  readonly damages = NPC_DAMAGE;
  readonly attributeLabels: Record<NpcAttribute, string> = {
    BODY: 'Corpo',
    MIND: 'Mente',
    PRESENCE: 'Presença',
    TECHNIQUE: 'Técnica',
    PERCEPTION: 'Percepção',
  };
  readonly damageLabels: Record<NpcDamage, string> = {
    light: 'Leve',
    moderate: 'Moderado',
    severe: 'Severo',
    grave: 'Grave',
    devastating: 'Devastador',
  };
  readonly tagTypes: Array<{ value: NpcTagType; label: string }> = [
    { value: 'competence', label: 'Competência' },
    { value: 'property', label: 'Propriedade' },
    { value: 'trigger', label: 'Gatilho' },
    { value: 'limitation', label: 'Limitação' },
  ];
  readonly tagLabels = Object.fromEntries(this.tagTypes.map(type => [type.value, type.label]));
  readonly threatOptions = ['Figurante', 'Comum', 'Elite', 'Chefe', 'Massiva', 'Terrível'].map(
    (name, index) => ({ value: index + 1, label: `NA ${index + 1} · ${name}` }),
  );
  readonly attributeOptions = this.attributes.map(value => ({ value, label: this.attributeLabels[value] }));
  readonly damageOptions = this.damages.map(value => ({ value, label: this.damageLabels[value] }));
  readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(120)]],
    color: '#a1a1aa',
    concept: '',
    threatLevel: new FormControl<number | null>(null),
    protection: '',
    lifeAdjustment: 0,
    resistanceAdjustment: 0,
    tags: new FormArray<ReturnType<IrpwNpcCatalogComponent['tagForm']>>([]),
    actions: new FormArray<ReturnType<IrpwNpcCatalogComponent['actionForm']>>(
      [],
    ),
    signatures: new FormArray<
      ReturnType<IrpwNpcCatalogComponent['actionForm']>
    >([]),
    resistances: '',
    weaknesses: '',
    notes: '',
  });
  readonly filtered = computed(() => {
    const search = this.search().trim().toLocaleLowerCase('pt-BR');
    return this.all().filter((npc) =>
      `${npc.name} ${npc.definition.concept}`
        .toLocaleLowerCase('pt-BR')
        .includes(search),
    );
  });
  readonly catalogPortraits = computed(() => {
    return new Map(this.all().map((npc) => [
      npc.id,
      npc.portraitImageId ? this.images.getImage('IRPWNpc', npc.id, 'portrait') : null,
    ]));
  });
  readonly ruleErrors = computed(() => {
    this.version();
    return validateNpcDefinition(this.definition());
  });
  private adjustmentOptions(base: number): SliderFieldOptions {
    return { version: 1, kind: 'slider', min: Math.max(-5, -base), max: 5, step: 1, defaultValue: 0 };
  }

  updateThreatLevel(level: number | null): void {
    const controls = this.form.controls;
    this.updateControl(controls.threatLevel, level);
    if (level === null) return;
    for (const [control, base] of [
      [controls.lifeAdjustment, 2 * level],
      [controls.resistanceAdjustment, level],
    ] as const) {
      if (control.value < -base) this.updateControl(control, -base);
    }
  }

  readonly preview = computed(() => {
    this.version();
    try {
      // Incomplete tags and actions should not hide the resource controls.
      const { threatLevel, protection, lifeAdjustment, resistanceAdjustment } = this.form.getRawValue();
      const values = calculateNpc({
        ...createNpcDefinition(), threatLevel, protection, lifeAdjustment, resistanceAdjustment,
      });
      return values && {
        ...values,
        lifeOptions: this.adjustmentOptions(values.lifeBase),
        resistanceOptions: this.adjustmentOptions(values.resistanceBase),
        lifeBoxes: Array.from({ length: values.life }),
        resistanceBoxes: Array.from({ length: values.resistance }),
      };
    } catch {
      return null;
    }
  });
  readonly icons = { ...ATTRIBUTE_GROUP_ICON, PERCEPTION: 'fa-eye' };
  readonly attributeRolls = computed(() => {
    this.version();
    const threatLevel = this.form.controls.threatLevel.value;
    if (threatLevel === null || !this.preview()) return [];
    const tags = this.form.controls.tags.getRawValue();
    const signed = (value: number) => (value >= 0 ? '+' : '') + value;
    return this.attributes.map(attribute => {
      const variants = tags.flatMap((tag, index) => {
        if (tag.type !== 'competence' || (tag.attribute && tag.attribute !== attribute) ||
            (!tag.diceModifier && !tag.modifier)) return [];
        // Isolate the tag so unrelated incomplete form fields cannot block the preview.
        const definition = { ...createNpcDefinition(), threatLevel, tags: [tag] };
        if (validateNpcDefinition(definition).length) return [];
        const roll = buildNpcRoll(definition, 'attribute:' + attribute, tag.id);
        const change = [
          tag.diceModifier ? signed(tag.diceModifier) + 'd10' : '',
          tag.modifier ? signed(tag.modifier) : '',
        ].filter(Boolean).join(' ');
        return [{
          index, name: tag.name, change, context: tag.context || tag.description,
          result: roll.attempts + 'd10' + signed(roll.totalModifier),
        }];
      });
      return { attribute, variants };
    });
  });

  readonly portrait = computed(() => {
    this.version();
    const id = this.selected()?.id;
    return id ? this.images.getImage('IRPWNpc', id, 'portrait') : null;
  });

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.version.update((value) => value + 1);
      this.notice.set('');
    });
  }

  reload(archived = this.includeArchived()): void {
    this.includeArchived.set(archived);
    try {
      this.all.set(this.catalog.list(archived));
    } catch (error) {
      this.fail(error);
    }
  }

  updateControl<T>(control: FormControl<T>, value: T): void {
    if (control.value === value) return;
    control.setValue(value);
    control.markAsDirty();
  }

  updateModifier(control: FormControl<number>, value: string | number | null): void {
    this.updateControl(control, Number(value ?? 0));
  }

  updateTagType(index: number, value: NpcTagType | null): void {
    if (value === null) return;
    this.updateControl(this.form.controls.tags.at(index).controls.type, value);
    this.tagTypeChanged(index);
  }

  select(npc: IrpwCatalogNpc): void {
    if (this.form.dirty) {
      this.error.set(
        'Salve ou descarte as alterações antes de abrir outro PNJ.',
      );
      return;
    }
    this.load(npc);
  }

  create(): void {
    if (!this.form.dirty) this.load(this.catalog.createDraft());
  }

  cancel(): void {
    const id = this.selected()?.id;
    if (id) this.load(this.catalog.get(id)!);
    else {
      this.selected.set(null);
      this.form.markAsPristine();
      this.error.set('');
    }
  }

  save(): void {
    const selected = this.selected();
    if (!selected) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.editorSection.set('base');
      this.error.set('Confira o nome do PNJ.');
      return;
    }
    if (this.ruleErrors().length) {
      this.error.set('');
      return;
    }
    try {
      const saved = this.catalog.save({
        ...selected,
        name: this.form.controls.name.value,
        color: this.form.controls.color.value,
        definition: this.definition(),
      });
      this.load(saved);
      this.reload();
      this.notice.set('PNJ salvo.');
    } catch (error) {
      this.fail(error);
    }
  }

  duplicate(): void {
    const selected = this.selected();
    if (!selected?.id || this.form.dirty) return;
    try {
      this.load(this.catalog.duplicate(selected));
      this.reload();
      this.notice.set('Cópia criada.');
    } catch (error) {
      this.fail(error);
    }
  }

  async deleteNpc(): Promise<void> {
    const npc = this.selected();
    if (!npc?.id || this.form.dirty) return;
    const accepted = await this.confirm.ask(`Excluir “${npc.name}” permanentemente? As cópias nas Histórias serão preservadas.`);
    if (!accepted || this.selected()?.id !== npc.id || this.form.dirty) return;
    try {
      this.catalog.deleteNpc(npc.id);
      this.selected.set(null);
      this.reload();
      this.notice.set('PNJ excluído do catálogo.');
    } catch (error) {
      this.fail(error);
    }
  }

  archive(): void {
    const selected = this.selected();
    if (!selected?.id || this.form.dirty) return;
    try {
      this.catalog.archive(selected.id);
      this.selected.set(null);
      this.form.markAsPristine();
      this.reload();
      this.notice.set(
        'PNJ arquivado. As cópias nas Histórias foram preservadas.',
      );
    } catch (error) {
      this.fail(error);
    }
  }

  uploadPortrait(): void {
    const selected = this.selected();
    if (!selected?.id || this.form.dirty) return;
    this.dialog
      .open(ImageUploaderComponent, {
        data: {
          entityTable: 'IRPWNpc',
          entityId: selected.id,
          usageKey: 'portrait',
          aspectRatio: 1,
        },
        width: 'min(95vw, 700px)',
      })
      .closed.subscribe(() => {
        try {
          const current = this.catalog.get(selected.id);
          if (!current) return;
          const image = this.images.getImage(
            'IRPWNpc',
            selected.id,
            'portrait',
          );
          this.load(
            this.catalog.save({
              ...current,
              portraitImageId: image?.id ?? null,
            }),
          );
          this.reload();
        } catch (error) {
          this.fail(error);
        }
      });
  }

  addTag(): void {
    this.form.controls.tags.push(this.tagForm());
    this.selectedTag.set(this.form.controls.tags.length - 1);
    this.form.markAsDirty();
  }
  addAction(signature = false): void {
    const list = signature
      ? this.form.controls.signatures
      : this.form.controls.actions;
    if (!signature && list.length >= 4) return;
    list.push(this.actionForm());
    this.selectedAction.set({ list: signature ? 'signatures' : 'actions', index: list.length - 1 });
    this.form.markAsDirty();
  }
  remove(list: 'tags' | 'actions' | 'signatures', index: number): void {
    this.form.controls[list].removeAt(index);
    if (list === 'tags') this.selectedTag.set(Math.max(0, Math.min(index, this.form.controls.tags.length - 1)));
    else this.selectedAction.set(null);
    this.form.markAsDirty();
  }
  tagTypeChanged(index: number): void {
    const tag = this.form.controls.tags.at(index);
    if (tag.controls.type.value !== 'competence')
      tag.patchValue({ modifier: 0, diceModifier: 0 });
  }
  clearProtectionAdjustment(): void {
    if (!this.form.controls.protection.value.trim())
      this.form.controls.resistanceAdjustment.setValue(0);
  }

  private load(npc: IrpwCatalogNpc): void {
    this.selected.set(structuredClone(npc));
    this.editorSection.set('base');
    this.selectedTag.set(0);
    this.selectedAction.set(null);
    this.form.controls.tags.clear();
    this.form.controls.actions.clear();
    this.form.controls.signatures.clear();
    npc.definition.tags.forEach((tag) =>
      this.form.controls.tags.push(this.tagForm(tag)),
    );
    npc.definition.actions.forEach((action) =>
      this.form.controls.actions.push(this.actionForm(action)),
    );
    npc.definition.signatures.forEach((action) =>
      this.form.controls.signatures.push(this.actionForm(action)),
    );
    const { tags, actions, signatures, version, ...definition } =
      npc.definition;
    this.form.patchValue({ ...definition, name: npc.name, color: npc.color });
    this.form.markAsPristine();
    this.error.set('');
    this.notice.set('');
    this.version.update((value) => value + 1);
  }

  private definition(): NpcDefinition {
    const { name, color, ...definition } = this.form.getRawValue();
    return { version: 1, ...definition };
  }
  private tagForm(tag?: NpcTag) {
    return this.fb.group({
      id: tag?.id ?? crypto.randomUUID(),
      name: tag?.name ?? '',
      type: this.fb.control<NpcTagType>(tag?.type ?? 'competence'),
      description: tag?.description ?? '',
      attribute: new FormControl<NpcAttribute | null>(tag?.attribute ?? null),
      diceModifier: tag?.diceModifier ?? 0,
      modifier: tag?.modifier ?? 0,
      context: tag?.context ?? '',
    });
  }
  private actionForm(action?: NpcAction) {
    return this.fb.group({
      id: action?.id ?? crypto.randomUUID(),
      name: action?.name ?? '',
      attribute: this.fb.control<NpcAttribute>(action?.attribute ?? 'BODY'),
      description: action?.description ?? '',
      damage: new FormControl<NpcDamage | null>(action?.damage ?? null),
      target: action?.target ?? '',
      resistance: action?.resistance ?? '',
      usage: action?.usage ?? '',
      cost: action?.cost ?? '',
      cooldown: action?.cooldown ?? '',
    });
  }
  private fail(error: unknown): void {
    this.error.set(
      error instanceof Error
        ? error.message
        : 'Não foi possível salvar. Tente novamente.',
    );
  }
}
