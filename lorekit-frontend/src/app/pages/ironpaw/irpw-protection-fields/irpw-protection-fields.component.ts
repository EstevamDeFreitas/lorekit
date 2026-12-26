import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ComboBoxComponent } from '../../../components/combo-box/combo-box.component';
import { FormsModule } from '@angular/forms';
import { TextAreaComponent } from '../../../components/text-area/text-area.component';
import {
  COVERAGE_LABEL, IRPW_DAMAGE_LABEL, IRPW_PROTECTION_LABEL, IrpwProtection, PROTECTION_CR,
  IrpwDamageDescriptor, protectionDamages, protectionGrade, ProtectionRegion, RESISTANCE_LABEL, protectionRequiresUnique,
} from '../../../models/irpw-item.model';

@Component({
  selector: 'irpw-protection-fields',
  imports: [ComboBoxComponent, FormsModule, TextAreaComponent],
  templateUrl: './irpw-protection-fields.component.html',
  styleUrl: './irpw-protection-fields.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IrpwProtectionFieldsComponent {
  readonly protection = input.required<IrpwProtection>();
  readonly changed = output<IrpwProtection>();
  readonly tiers = Object.entries(IRPW_PROTECTION_LABEL).map(([value, label]) => ({ value, label }));
  readonly regions = Object.keys(COVERAGE_LABEL) as ProtectionRegion[];
  readonly regionLabel = COVERAGE_LABEL;
  readonly damageTypes = Object.entries(IRPW_DAMAGE_LABEL).map(([value, label]) => ({ value, label }));
  readonly strengths = Object.entries(RESISTANCE_LABEL).map(([value, label]) => ({ value, label }));
  readonly cr = PROTECTION_CR;
  readonly unique = protectionRequiresUnique;

  readonly grade = protectionGrade;
  readonly damages = protectionDamages;

  damageSlots(selected: IrpwDamageDescriptor[]) {
    return selected.length < this.damageTypes.length ? [...selected, null] : selected;
  }

  available(index: number) {
    const selected = protectionDamages(this.protection());
    return this.damageTypes.filter(option => !selected.some((value, i) => value === option.value && i !== index));
  }

  setDamage(index: number, value: IrpwDamageDescriptor | null): void {
    const damageTypes = protectionDamages(this.protection());
    if (value) damageTypes[index] = value;
    else damageTypes.splice(index, 1);
    this.update({ damageTypes });
  }

  update(change: Partial<IrpwProtection>): void {
    const next = { coverage: [], ...this.protection(), ...change };
    next.damageTypes = protectionDamages(next);
    delete next.damage;
    if (change.tier && next.resistance === 'medium' && this.protection().tier === 'heavy') delete next.resistance;
    if (next.damageTypes.length) next.resistance = protectionGrade(next);
    else delete next.resistance;
    if (!Number.isSafeInteger(next.extraCR) || (next.extraCR ?? 0) < 0) delete next.extraCR;
    this.changed.emit(next);
  }

  toggleRegion(region: ProtectionRegion): void {
    const coverage = new Set(this.protection().coverage);
    if (coverage.has(region)) coverage.delete(region);
    else coverage.add(region);
    this.update({ coverage: [...coverage] });
  }
}
