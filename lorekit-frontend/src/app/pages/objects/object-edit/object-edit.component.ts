import { EntityAtlasBackgroundComponent } from '../../../components/entity-atlas-background/entity-atlas-background.component';
import { EntityHistoryContextDirective } from '../../../directives/entity-history-context.directive';
import { HistoryFieldDirective } from '../../../directives/history-field.directive';
import { DialogRef, DIALOG_DATA } from '@angular/cdk/dialog';
import { DestroyRef, Component, computed, inject, input, OnInit } from '@angular/core';
import { FlushableDebounce } from '../../../utils/flushable-debounce';
import { Router, ActivatedRoute } from '@angular/router';
import { getImageByUsageKey } from '../../../models/image.model';
import { getPersonalizationValue } from '../../../models/personalization.model';
import { LocationService } from '../../../services/location.service';
import { ObjectService } from '../../../services/object.service';
import { ObjectTypeService } from '../../../services/object-type.service';
import { WorldService } from '../../../services/world.service';
import { WorldObject, ObjectType } from '../../../models/object.model';
import { World } from '../../../models/world.model';
import { Location } from '../../../models/location.model';
import { FormField } from '../../../components/form-overlay/form-overlay.component';
import { FormsModule } from '@angular/forms';
import { EditorComponent } from '../../../components/editor/editor.component';
import { EntityLateralMenuButtonComponent } from '../../../components/entity-lateral-menu-button/entity-lateral-menu-button.component';
import { IconButtonComponent } from '../../../components/icon-button/icon-button.component';
import { PersonalizationButtonComponent } from '../../../components/personalization-button/personalization-button.component';
import { SafeDeleteButtonComponent } from '../../../components/safe-delete-button/safe-delete-button.component';
import { NavButtonComponent } from '../../../components/nav-button/nav-button.component';
import { UiFieldConfigButtonComponent } from '../../../components/ui-field-config-button/ui-field-config-button.component';
import { EntityConfiguredFieldsComponent } from '../../../components/entity-configured-fields/entity-configured-fields.component';
import { EntityChangeService } from '../../../services/entity-change.service';
import { CurrentEntityPageStateService, activeLayoutTabId, layoutTabStateId, resolveEntityTab } from '../../../services/current-entity-page-state.service';
import { AssetUrlPipe } from '../../../pipes/asset-url.pipe';
import { UiConfigPayload } from '../../../models/ui-field-config.model';
import { UiFieldConfigService, getSystemDefaultConfig } from '../../../services/ui-field-config.service';

@Component({
  selector: 'app-object-edit',
  imports: [EntityAtlasBackgroundComponent, EntityHistoryContextDirective, HistoryFieldDirective, IconButtonComponent, PersonalizationButtonComponent, FormsModule, EditorComponent, EntityLateralMenuButtonComponent, SafeDeleteButtonComponent, NavButtonComponent, UiFieldConfigButtonComponent, EntityConfiguredFieldsComponent, AssetUrlPipe],
  templateUrl: './object-edit.component.html',
  styleUrl: './object-edit.component.css',
})
export class ObjectEditComponent implements OnInit {
  dialogref = inject<DialogRef<any>>(DialogRef<any>, { optional: true });
  data = inject<any>(DIALOG_DATA, { optional: true });

  private router = inject(Router);
  private activatedRoute = inject(ActivatedRoute);
  private worldService = inject(WorldService);
  private locationService = inject(LocationService);
  private objectService = inject(ObjectService);
  private entityChangeService = inject(EntityChangeService);
  private currentEntityPageStateService = inject(CurrentEntityPageStateService);
  private uiFieldConfigService = inject(UiFieldConfigService);
  private objectTypeService = inject(ObjectTypeService);
  public getPersonalizationValue = getPersonalizationValue;
  public getImageByUsageKey = getImageByUsageKey;

  currentTab: string = 'history';
  fieldLayout: UiConfigPayload = getSystemDefaultConfig('Object');
  readonly layoutTabStateId = layoutTabStateId;
  activeLayoutTabId = () => activeLayoutTabId(this.currentTab, this.fieldLayout);

  refreshFieldLayout(): void {
    this.fieldLayout = this.uiFieldConfigService.getResolvedConfig('Object', this.objectId());
    this.currentTab = resolveEntityTab(this.currentTab, this.fieldLayout, ['history']);
  }

  isInDialog = computed(() => !!this.dialogref);

  protected readonly isRouteComponent = computed(() => {
    return this.router.routerState.root.firstChild?.component === ObjectEditComponent ||
      this.activatedRoute.component === ObjectEditComponent;
  });

  objectIdInput = input<string | null>(null);

  readonly objectId = computed(() => {
    const inputId = this.objectIdInput();
    if (inputId) {
      return inputId;
    }

    if (this.data?.id) {
      return this.data.id as string;
    }

    return this.activatedRoute.snapshot.paramMap.get('objectId') ?? '';
  });

  object: WorldObject = {} as WorldObject;

  selectedWorldId: string | null = null;
  selectedLocationId: string | null = null;
  selectedObjectTypeId: string | null = null;
  availableObjectTypes: ObjectType[] = [];

  isLoading = true;

  private readonly saveTask = new FlushableDebounce(inject(DestroyRef), 500);

  availableWorlds: World[] = [];
  availableLocations: Location[] = [];

  selectTab(tab: string): void {
    this.currentTab = tab;
    this.currentEntityPageStateService.setCurrentTab('Object', this.objectId(), tab);
  }

  private restoreCurrentTab(): void {
    this.currentTab = this.currentEntityPageStateService.getCurrentTab('Object', this.objectId(), 'history');
  }

  ngOnInit(): void {
    this.restoreCurrentTab();
    this.getObject();
    this.getWorldsAndLocations();
    this.isLoading = false;
  }

  getObject() {
    this.object = this.objectService.getObject(this.objectId());
    this.refreshFieldLayout();

    this.selectedLocationId = this.object.ParentLocation ? this.object.ParentLocation.id : null;
    this.selectedWorldId = this.object.ParentWorld ? this.object.ParentWorld.id : null;
    this.selectedObjectTypeId = this.object.ObjectType ? this.object.ObjectType.id : null;
  }

  getWorldsAndLocations() {
    this.availableWorlds = this.worldService.getWorlds();
    this.availableLocations = this.locationService.getLocationByWorldId(this.selectedWorldId || '');
    this.availableObjectTypes = this.objectTypeService.getObjectTypes();
  }

  saveObject() {
    this.saveTask.schedule(() => {
      this.objectService.saveObject(this.object, this.selectedWorldId, this.selectedLocationId, this.selectedObjectTypeId);
      this.entityChangeService.notifySave('Object', this.object.id);
    });
  }

  onEditorSave($event: any, field: string) {
    this.object[field as keyof WorldObject] = JSON.stringify($event) as any;
    this.saveObject();
  }

  onFieldsSave(formData: Record<string, string>) {
    this.object.concept = formData['concept'];
    this.object.age = formData['age'];
    this.selectedWorldId = formData['world'];
    this.selectedLocationId = formData['location'];
    this.selectedObjectTypeId = formData['objectType'];

    this.saveObject();
  }

  getFormFields(): FormField[] {
    return [
      // { key: 'concept', label: 'Conceito', value: this.object.concept || '', type: 'text-area' },
      { key: 'objectType', label: 'Tipo de Objeto', value: this.object.ObjectType ? this.object.ObjectType.id : '', options: this.availableObjectTypes, optionCompareProp: 'id', optionDisplayProp: 'name' },
      { key: 'world', label: 'Mundo', value: this.object.ParentWorld ? this.object.ParentWorld.id : '', options: this.availableWorlds, optionCompareProp: 'id', optionDisplayProp: 'name' },
      { key: 'location', label: 'Local de Origem', value: this.object.ParentLocation ? this.object.ParentLocation.id : '', options: this.availableLocations, optionCompareProp: 'id', optionDisplayProp: 'name' },
    ];
  }
}
