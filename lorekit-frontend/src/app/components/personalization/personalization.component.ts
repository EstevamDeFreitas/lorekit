import { Dialog, DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, DestroyRef, Injector, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Image } from '../../models/image.model';
import { Personalization, WeakRelationship } from '../../models/personalization.model';
import { ImageService } from '../../services/image.service';
import { PersonalizationService } from '../../services/personalization.service';
import { EntityChangeService } from '../../services/entity-change.service';
import { ButtonComponent } from '../button/button.component';
import { IconSelectorComponent } from '../icon-selector/icon-selector.component';
import { ImageUploaderComponent } from '../ImageUploader/image-uploader.component';
import { InputComponent } from '../input/input.component';
import { IconButtonComponent } from "../icon-button/icon-button.component";
import { AssetUrlPipe } from '../../pipes/asset-url.pipe';
import { ImageCropDialogComponent, type ImageCropDialogData } from '../image-crop-dialog/image-crop-dialog.component';

export interface SharedPersonalization {
  title: string;
  color: string | null;
  background?: { url: string | null; exists: boolean };
  save(options: { color: string | null; background: File | null | undefined }): Promise<void>;
}

@Component({
  selector: 'app-personalization',
  imports: [
    InputComponent,
    ButtonComponent,
    FormsModule,
    IconSelectorComponent,
    IconButtonComponent,
    AssetUrlPipe,
],
  templateUrl: './personalization.component.html',
  styleUrl: './personalization.component.css',
  changeDetection: ChangeDetectionStrategy.Default,
})
export class PersonalizationComponent {
  readonly dialogref = inject<DialogRef<void>>(DialogRef);
  private readonly data = inject<WeakRelationship | SharedPersonalization>(DIALOG_DATA);
  readonly shared = 'save' in this.data ? this.data : null;
  readonly relationshipInfo = 'save' in this.data ? null : this.data;
  readonly imageDropTarget = signal<string | null>(null);

  personalizationData: Personalization = new Personalization();
  personalizationContent: Record<string, string> = {};

  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly sharedImageUrl = signal(this.shared?.background?.url ?? null);
  readonly hasSharedBackground = signal(this.shared?.background?.exists ?? false);
  private sharedImage: File | null | undefined;
  private previewUrl: string | null = null;

  backgroundImage: Image | null = null;
  profileImage: Image | null = null;
  fullBodyImage: Image | null = null;

  readonly backgroundAspectRatio = 5 / 1;
  readonly profileAspectRatio = 1 / 1;
  readonly fullBodyAspectRatio = 20 / 35;
  readonly sidebarAspectRatio = 2 / 3;

  constructor() {
    if (this.shared) {
      this.personalizationContent['color'] = this.shared.color ?? '';
      inject(DestroyRef).onDestroy(() => {
        if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
      });
    } else {
      this.loadPersonalization();
    }
  }

  processPersonalizationContent(): void {
    this.personalizationContent = JSON.parse(
      this.personalizationData.contentJson || '{}'
    ) as Record<string, string>;
  }

  loadPersonalization(): void {
    const relationship = this.relationshipInfo;
    if (!relationship) return;
    this.personalizationData = this.injector.get(PersonalizationService).getPersonalization(
      relationship.entityTable,
      relationship.entityId
    );
    this.personalizationData =
      this.personalizationData || new Personalization(undefined, '{}');

    this.processPersonalizationContent();
    this.loadImages();
  }

  async savePersonalization(): Promise<void> {
    if (this.saving()) return;
    if (this.shared) {
      this.saving.set(true);
      this.error.set('');
      this.dialogref.disableClose = true;
      try {
        await this.shared.save({ color: this.personalizationContent['color'] || null, background: this.sharedImage });
        this.dialogref.close();
      } catch (error) {
        this.error.set(error instanceof Error ? error.message : 'Não foi possível salvar a personalização.');
      } finally {
        this.dialogref.disableClose = false;
        this.saving.set(false);
      }
      return;
    }
    const relationship = this.relationshipInfo;
    if (!relationship) return;
    this.personalizationData.contentJson = JSON.stringify(this.personalizationContent);
    this.injector.get(PersonalizationService).savePersonalization(
      this.personalizationData,
      relationship.entityTable,
      relationship.entityId
    );
    this.injector.get(EntityChangeService).notifySave(relationship.entityTable, relationship.entityId);
    this.dialogref.close();
  }

  loadImages(): void {
    const relationship = this.relationshipInfo;
    if (!relationship) return;
    const imageService = this.injector.get(ImageService);
    this.backgroundImage = imageService.getImage(
      relationship.entityTable,
      relationship.entityId,
      'default'
    );
    this.profileImage = imageService.getImage(
      relationship.entityTable,
      relationship.entityId,
      'profile'
    );
    this.fullBodyImage = imageService.getImage(
      relationship.entityTable,
      relationship.entityId,
      'fullBody'
    );
  }

  openImageUploader(
    usageKey: string,
    aspectRatio?: number,
    initialFile?: File
  ): void {
    if (!this.relationshipInfo) return;
    const dialogRef = this.dialog.open(ImageUploaderComponent, {
      data: {
        entityTable: this.relationshipInfo.entityTable,
        entityId: this.relationshipInfo.entityId,
        usageKey,
        aspectRatio,
        initialFile,
      },
      panelClass: 'screen-dialog',
      width: '30rem',
      maxWidth: '95vw',
    });

    dialogRef.closed.subscribe(() => this.loadImages());
  }

  setSharedBackground(file: File | null): void {
    if (this.saving()) return;
    if (file && !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      this.error.set('Escolha uma imagem PNG, JPEG ou WebP.');
      return;
    }
    this.error.set('');
    if (file) {
      const imageSrc = URL.createObjectURL(file);
      const data: ImageCropDialogData = { imageSrc, aspectRatio: this.sidebarAspectRatio, imageType: file.type };
      this.dialog.open<Blob>(ImageCropDialogComponent, {
        data, width: 'min(95vw, 900px)', maxWidth: '95vw', maxHeight: '95vh', panelClass: 'bg-transparent',
      }).closed.subscribe(cropped => {
        URL.revokeObjectURL(imageSrc);
        if (cropped) this.setSharedPreview(new File([cropped], file.name, { type: cropped.type }));
      });
      return;
    }
    this.setSharedPreview(null);
  }

  chooseSharedBackground(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) this.setSharedBackground(file);
    input.value = '';
  }

  private setSharedPreview(file: File | null): void {
    if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
    this.previewUrl = file ? URL.createObjectURL(file) : null;
    this.sharedImage = file;
    this.sharedImageUrl.set(this.previewUrl);
    this.hasSharedBackground.set(!!file);
  }

  allowImageDrop(event: DragEvent, usageKey: string): void {
    if (!this.hasImageFile(event.dataTransfer)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
    this.imageDropTarget.set(usageKey);
  }

  leaveImageDrop(event: DragEvent, usageKey: string): void {
    const container = event.currentTarget as Node;
    if (event.relatedTarget instanceof Node && container.contains(event.relatedTarget)) {
      return;
    }
    if (this.imageDropTarget() === usageKey) {
      this.imageDropTarget.set(null);
    }
  }

  dropImage(event: DragEvent, usageKey: string, aspectRatio: number): void {
    event.preventDefault();
    event.stopPropagation();
    this.imageDropTarget.set(null);
    const file = this.getImageFile(event.dataTransfer);
    if (file) {
      if (this.shared) {
        this.setSharedBackground(file);
        return;
      }
      this.openImageUploader(usageKey, aspectRatio, file);
    }
  }

  onColorChange(hex: string): void {
    this.personalizationContent['color'] = this.normalizeHex(
      hex,
      this.personalizationContent['color']
    );
  }

  onHexInput(value: string): void {
    this.personalizationContent['color'] = this.normalizeHex(
      value,
      this.personalizationContent['color']
    );
  }

  private hasImageFile(dataTransfer: DataTransfer | null): boolean {
    return Array.from(dataTransfer?.items ?? []).some(
      item => item.kind === 'file' && item.type.startsWith('image/')
    ) || !!this.getImageFile(dataTransfer);
  }

  private getImageFile(dataTransfer: DataTransfer | null): File | undefined {
    return Array.from(dataTransfer?.files ?? []).find(file =>
      file.type.startsWith('image/')
    );
  }

  private normalizeHex(value: string, fallback: string = '#000000'): string {
    if (!value) {
      return fallback || '#000000';
    }

    let normalized = value.trim().toUpperCase();
    if (!normalized.startsWith('#')) {
      normalized = `#${normalized}`;
    }

    const shortHex = /^#([0-9A-F]{3})$/i;
    if (shortHex.test(normalized)) {
      normalized = normalized.replace(shortHex, (_match, group: string) => {
        const [red, green, blue] = group;
        return `#${red}${red}${green}${green}${blue}${blue}`.toUpperCase();
      });
    }

    return /^#([0-9A-F]{6})$/i.test(normalized)
      ? normalized
      : fallback || '#000000';
  }
}
