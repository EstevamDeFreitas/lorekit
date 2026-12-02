import { EntityAtlasBackgroundComponent } from '../../../components/entity-atlas-background/entity-atlas-background.component';
import { EntityHistoryContextDirective } from '../../../directives/entity-history-context.directive';
import { HistoryFieldDirective } from '../../../directives/history-field.directive';
import { inject, DestroyRef, ChangeDetectionStrategy, Component, computed, effect, input } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { IconButtonComponent } from "../../../components/icon-button/icon-button.component";
import { PersonalizationButtonComponent } from "../../../components/personalization-button/personalization-button.component";
import { DocumentService } from '../../../services/document.service';
import { Document } from '../../../models/document.model';
import { LorekitDocument } from '../../../models/lorekit-document.model';
import { EditorComponent } from "../../../components/editor/editor.component";
import { Dialog, DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { SafeDeleteButtonComponent } from "../../../components/safe-delete-button/safe-delete-button.component";
import { EntityChangeService } from '../../../services/entity-change.service';
import { EntityLateralMenuButtonComponent } from "../../../components/entity-lateral-menu-button/entity-lateral-menu-button.component";
import { FormField } from '../../../components/form-overlay/form-overlay.component';
import { WorldService } from '../../../services/world.service';
import { World } from '../../../models/world.model';
import { getImageByUsageKey } from '../../../models/image.model';
import { getPersonalizationValue } from '../../../models/personalization.model';
import { AssetUrlPipe } from '../../../pipes/asset-url.pipe';

@Component({
  selector: 'app-document-edit',
  standalone: true,
  imports: [EntityAtlasBackgroundComponent, EntityHistoryContextDirective, HistoryFieldDirective, IconButtonComponent, PersonalizationButtonComponent, FormsModule, EditorComponent, SafeDeleteButtonComponent, EntityLateralMenuButtonComponent, AssetUrlPipe],
  template: `
  <div [historyEntity]="{ table: 'Document', id: document.id || '' }" [historyModel]="document" class="flex flex-col entity-edit-shell atlas-entity-shell @container">
    <app-entity-atlas-background [seed]="'Document:' + (document.id || document.title)" [color]="getPersonalizationValue(document, 'color') || undefined" />
    @if(getImageByUsageKey(document.Images, 'default') != null){
      @let img = getImageByUsageKey(document.Images, 'default');
      <div class="entity-cover atlas-document-cover">
        <img [src]="img | assetUrl" class="entity-cover__image" alt="">
        <div class="absolute inset-0 bg-gradient-to-b from-transparent to-zinc-950"></div>
      </div>
    }
    @else{
      <div class="entity-cover" [style.background-image]="'linear-gradient(to bottom, ' + (getPersonalizationValue(document, 'color') || 'var(--color-zinc-800)') + ', var(--color-zinc-950)'"></div>
    }
    <br>
    <div class="flex flex-row flex-wrap items-center gap-y-2 entity-titlebar sticky py-2 top-0 z-50">
      @if (isRouteComponent()){
        <app-icon-button class="me-5" buttonType="whiteActive" icon="fa-solid fa-angle-left" size="2xl" title="Voltar" [route]="getReturnUrl()"></app-icon-button>
      }
      <input [historyField]="{ column: 'title', label: 'Título' }" type="text" (blur)="saveDocument()" class="min-w-0 flex-5 text-2xl font-bold bg-transparent border-0 focus:ring-0 focus:outline-0" [(ngModel)]="document.title" />
      <div class="flex flex-row flex-wrap gap-2 ms-auto">
        <!-- <app-entity-transfer-button [entityId]="documentId()" [entityTable]="'Document'" [size]="'xl'"></app-entity-transfer-button> -->
        @if (!isLoading && showLateralMenu()) {
          <app-entity-lateral-menu-button
            [fields]="getFormFields()"
            (onSave)="onFieldsSave($event)"
            entityTable="Document"
            [entityId]="document.id">
          </app-entity-lateral-menu-button>
        }
        <app-personalization-button [entityId]="documentId()" [entityTable]="'Document'" [size]="'xl'" (onClose)="loadDocument()"></app-personalization-button>
        <app-safe-delete-button [entityName]="document.title" [entityId]="document.id" [entityTable]="'Document'" [size]="'xl'"></app-safe-delete-button>
      </div>
    </div>
    <div class="flex flex-col @2xl:flex-row gap-4 mt-3">
      <div class="flex flex-col flex-1 entity-properties-panel">
        @if (!isLoading) {
          <app-editor [historyField]="{ column: 'content', label: 'Conteúdo' }" [entityId]="document.id" entityTable="Document" [entityName]="document.title" [document]="document.content || ''" (saveDocument)="saveDocument($event)" class="w-full" style="--tiptap-toolbar-sticky-top: 5rem"></app-editor>
        }
      </div>
    </div>
  </div>`,
  styleUrl: './document-edit.component.css',
  changeDetection: ChangeDetectionStrategy.Default
})
export class DocumentEditComponent {
  private readonly destroyRef = inject(DestroyRef);
  dialogref = inject<DialogRef<any>>(DialogRef<any>, { optional: true });
  data = inject<any>(DIALOG_DATA, { optional: true });
  private dialog = inject(Dialog);

  private currentRoute = inject(ActivatedRoute);
  private documentService = inject(DocumentService);
  private entityChangeService = inject(EntityChangeService);
  private router = inject(Router);
  private worldService = inject(WorldService);

  returnUrl?: string;
  public getImageByUsageKey = getImageByUsageKey;
  public getPersonalizationValue = getPersonalizationValue;

  document:Document = new Document();
  isLoading = true;
  documentArray:Array<Document> = [];
  availableWorlds: World[] = [];
  selectedWorldId: string | null = null;
  documentIdInput = input<string | null>(null);
  showLateralMenu = input<boolean>(true);

  readonly documentId = computed(() => {
    const inputId = this.documentIdInput();
    if (inputId) {
      return inputId;
    }

    if (this.data?.id) {
      return this.data.id as string;
    }

    return this.currentRoute.snapshot.paramMap.get('documentId') ?? '';
  });

  protected readonly isRouteComponent = computed(() => {
    return this.router.routerState.root.firstChild?.component === DocumentEditComponent ||
      this.currentRoute.component === DocumentEditComponent;
  });

  isInDialog = computed(() => !!this.dialogref);

  constructor() {
    this.currentRoute.queryParams.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(queryParams => {
      this.returnUrl = queryParams['returnUrl'];
    });

    effect(() => {
      const id = this.documentId();
      if (!id) {
        return;
      }

      this.loadDocument();
      this.loadDocuments();
    });

  }

  loadDocuments() {
    this.documentArray = this.documentService.getDocuments("Document", this.documentId());
  }

  loadDocument() {
    this.isLoading = true;
    this.document = this.documentService.getDocument(this.documentId());
    this.availableWorlds = this.worldService.getWorlds();
    this.selectedWorldId = this.document.ParentWorld?.id || this.documentService.getDocumentWorldId(this.document.id);
    this.isLoading = false;
  }

  saveDocument(content?: LorekitDocument) {
    if (this.isLoading) {
      return;
    }

    if (content) {
      this.document.content = JSON.stringify(content);
    }

    this.document = this.documentService.saveDocument(this.document, this.data?.entityTable, this.data?.entityId, this.selectedWorldId);
    this.entityChangeService.notifySave('Document', this.document.id);
  }

  getReturnUrl(){
    return this.returnUrl ? decodeURIComponent(this.returnUrl) : '/app/document';
  }

  createDocument(formData: Record<string, string>) {
    if (formData['name'].trim() === '') {
      return;
    }

    let newDoc = new Document('', formData['name'], '');

    newDoc = this.documentService.saveDocument(newDoc, 'Document', this.documentId());
    this.documentArray.push(newDoc);
  }

  openDocument(item: Document) {
    this.dialog.open(DocumentEditComponent, {
      data: { id: item.id, entityTable: "Document", entityId: this.documentId() },
      panelClass: ['screen-dialog', 'h-[100vh]', 'overflow-y-auto', 'scrollbar-dark'],
      height: '80vh',
      width: '80vw',
    });
  }

  getPersonalizationItem(item: any, key: string): string | null {
    if (item.Personalization && item.Personalization.contentJson != null && item.Personalization.contentJson != '') {
      return JSON.parse(item.Personalization.contentJson)[key] || null;
    }
    return null;
  }

  onFieldsSave(formData: Record<string, string>) {
    this.selectedWorldId = formData['world'] || null;
    this.saveDocument();
  }

  getFormFields(): FormField[] {
    return [
      { key: 'world', label: 'Mundo', value: this.selectedWorldId || '', options: this.availableWorlds, optionCompareProp: 'id', optionDisplayProp: 'name' },
    ];
  }
}
