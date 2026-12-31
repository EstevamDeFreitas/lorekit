import { Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ATTRIBUTE_GROUP_LABEL, ATTRIBUTE_GROUP_ICON, ATTRIBUTE_GROUP_SKILLS, AttributeGroupCode, SkillCode, SKILL_LABEL } from '../../../models/irpw-attributes-skills.model';

type Attributes = Record<AttributeGroupCode, { value?: number | null; skills: Record<string, number> }>;

@Component({
  selector: 'irpw-skill-editor',
  imports: [FormsModule],
  templateUrl: './irpw-skill-editor.component.html',
  styleUrl: './irpw-skill-editor.component.css',
})
export class IrpwSkillEditorComponent {
  readonly attributes = input.required<Attributes>();
  readonly mark = input(false);
  readonly changed = output<void>();
  readonly levels = ['Sem habilidade', 'Treinado', 'Intermediário', 'Mestre'];
  readonly prefix = 'skills-' + crypto.randomUUID();
  readonly attributeGroupEntries = Object.entries(ATTRIBUTE_GROUP_SKILLS) as [AttributeGroupCode, SkillCode[]][];
  readonly attributeGroupLabel = ATTRIBUTE_GROUP_LABEL;
  readonly attributeGroupIcon = ATTRIBUTE_GROUP_ICON;
  readonly skillLabel = SKILL_LABEL;

  getSkillLevel(group: AttributeGroupCode, skill: SkillCode) {
    return this.attributes()[group].skills[skill] ?? 0;
  }

  setLevel(group: AttributeGroupCode, skill: SkillCode, level: number, event: Event) {
    const next = this.getSkillLevel(group, skill) === level ? 0 : level;
    this.attributes()[group].skills[skill] = next;
    // Selecting a lower level still keeps that circle filled.
    (event.target as HTMLInputElement).checked = next >= level;
    this.changed.emit();
  }
}
