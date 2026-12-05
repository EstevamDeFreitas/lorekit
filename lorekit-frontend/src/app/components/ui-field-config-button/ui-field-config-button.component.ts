import { Component, inject, input, output } from '@angular/core';
import { IconButtonComponent } from '../icon-button/icon-button.component';
import { Dialog } from '@angular/cdk/dialog';
import { UiFieldConfigEditorComponent } from '../../pages/ui-field-config/ui-field-config-editor/ui-field-config-editor.component';

@Component({
  selector: 'app-ui-field-config-button',
  imports: [IconButtonComponent],
  template: `
    <app-icon-button
      icon="fa-solid fa-table-cells-large"
      buttonType="white"
      size="lg"
      title="Configurar layout de campos"
      (click)="goToConfig()">
    </app-icon-button>
  `,
  styleUrl: './ui-field-config-button.component.css',
})
export class UiFieldConfigButtonComponent {
  private dialog = inject(Dialog);

  entityTable = input.required<string>();
  entityId = input<string | null>(null);
  parentEntityTable = input<string | null>(null);
  parentEntityId = input<string | null>(null);
  parentLabel = input<string | null>(null);
  backRoute = input<string>('/app/culture/list');

  readonly layoutChanged = output<void>();

  goToConfig(): void {
    const ref = this.dialog.open(UiFieldConfigEditorComponent, {
      panelClass: ['screen-dialog', 'field-layout-dialog', 'overflow-y-auto', 'scrollbar-dark'],
      width: '95vw',
      maxWidth: '1400px',
      height: '90vh',
      data: {
        entityTable: this.entityTable(),
        entityId: this.entityId(),
        parentEntityTable: this.parentEntityTable(),
        parentEntityId: this.parentEntityId(),
        parentLabel: this.parentLabel(),
        allowParentSelection: false,
      },
    });
    ref.closed.subscribe(() => this.layoutChanged.emit());
  }
}
