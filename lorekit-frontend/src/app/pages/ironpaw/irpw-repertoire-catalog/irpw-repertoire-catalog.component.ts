import { Component, inject, input, signal, computed, effect, untracked } from '@angular/core';
import { ButtonComponent } from '../../../components/button/button.component';
import { InputComponent } from '../../../components/input/input.component';
import { ComboBoxComponent } from '../../../components/combo-box/combo-box.component';
import { ConfirmService } from '../../../components/confirm-dialog/confirm-dialog.component';
import { IrpwVocationHability as Ability } from '../../../models/irpw-vocation.model';
import { IrpwRepertoireService, Entry, Destination, TYPES, copyAbility, entryKey, weaknessCopy, pack, unpack } from '../../../services/irpw-repertoire.service';
import { IrpwRepertoireEditorComponent } from '../irpw-repertoire-editor/irpw-repertoire-editor.component';

@Component({
  selector: 'irpw-repertoire-catalog',
  imports: [ButtonComponent, InputComponent, ComboBoxComponent, IrpwRepertoireEditorComponent],
  templateUrl: './irpw-repertoire-catalog.component.html',
  styleUrl: './irpw-repertoire-catalog.component.css',
})
export class IrpwRepertoireCatalogComponent {
  private service = inject(IrpwRepertoireService);
  private confirm = inject(ConfirmService);
  active = input(true);
  entries = signal<Entry[]>([]);
  destinations: Destination[] = [];
  types = TYPES;
  weakness = false;
  hasWeakness = computed(() => this.selected().some(e => e.weakness));
  get targets() { return this.hasWeakness() ? this.destinations.filter(d => d.species) : this.destinations; }
  kinds = Object.entries({ ...TYPES, weakness: 'Fraqueza' }).map(([value,label]) => ({value,label}));
  query = signal('');
  kind = signal('');
  origin = signal('');
  origins = computed(() => [...new Set(this.entries().map(e => e.origin))].sort());
  visible = computed(() => this.entries().filter(e =>
    (!this.kind() || (e.weakness ? 'weakness' : e.ability.type) === this.kind()) && (!this.origin() || e.origin === this.origin()) &&
    [e.ability.name, e.ability.description, e.origin].join(' ').toLowerCase().includes(this.query().trim().toLowerCase())));
  checked = signal(new Set<string>());
  selected = computed(() => this.entries().filter(e => this.checked().has(e.key)));
  current: Entry | null = null;
  draft: Ability[] = [];
  dirty = false;
  group = '';
  packageName = '';
  target = '';
  message = '';
  constructor() { effect(() => { if (this.active()) untracked(() => this.reload()); }); }

  reload() {
    const { entries, destinations } = this.service.read();
    this.entries.set(entries);
    this.destinations = destinations;
    const selected = this.checked();
    this.checked.set(new Set(entries.filter(e => selected.has(e.key) && e.local).map(e => e.key)));
  }

  toggle(rows: Entry[], on: boolean) {
    const keys = new Set(this.checked());
    for (const row of rows) on ? keys.add(row.key) : keys.delete(row.key);
    this.checked.set(keys);
    if (!this.targets.some(d => d.key === this.target)) this.target = "";
  }

  async open(entry?: Entry, type: Ability['type'] | 'weakness' = 'technical') {
    if (this.dirty && !await this.confirm.ask('Descartar as alterações não salvas?')) return;
    this.current = entry ?? null;
    this.weakness = entry?.weakness ?? type === 'weakness';
    this.draft = [entry ? structuredClone(entry.ability) : {
      id: crypto.randomUUID(), name: '', description: '', type: type === 'weakness' ? undefined : type, rollSkill: type === 'magic' ? 'CONJURATION' : null,
    }];
    this.group = entry?.origin ?? '';
    this.dirty = false;
    this.message = '';
  }

  save() {
    const ability = this.weakness ? weaknessCopy(this.draft[0]) : copyAbility(this.draft[0]);
    if (!ability.name) return;
    if (this.current?.local) ability.id = this.current.key;
    const entry = { ability, weakness: this.weakness, key: ability.id!, local: true, origin: this.group.trim() || 'Biblioteca' };
    this.service.save([entry]);
    this.dirty = false;
    this.reload();
    this.query.set(''); this.kind.set(''); this.origin.set('');
    void this.open(entry);
    this.checked.set(new Set([entry.key]));
    this.message = 'Salvo na biblioteca.';
  }

  async remove() {
    const entry = this.current;
    if (!entry?.local || !await this.confirm.ask('Excluir esta entrada da biblioteca? As cópias nos repertórios serão mantidas.')) return;
    this.service.save([], entry.key);
    this.dirty = false;
    this.current = null;
    this.draft = [];
    this.origin.set('');
    this.reload();
    this.message = 'Entrada excluída.';
  }

  exportDraft() {
    const ability = this.draft[0];
    this.export([{ key: '', origin: this.group, weakness: this.weakness, ability, local: true }], ability.name || '');
  }

  export(rows: Entry[], name: string) {
    const title = name.trim() || 'Repertório Ironpaw';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([pack(title, rows)], {type:'application/json'}));
    link.download = title.replace(/[^\p{L}\p{N} _-]/gu, '_') + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  async importFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      if (file.size > 10_000_000) throw Error();
      const text = await file.text();
      const rows = unpack(text);
      const known = new Set(this.entries().filter(e => e.local).map(e => entryKey(e)));
      const fresh = rows.filter(e => {
        const key = entryKey(e);
        if (known.has(key)) return false;
        known.add(key);
        return true;
      });
      if (!fresh.length) { this.message = 'Todas as entradas já estão na biblioteca.'; return; }
      if (!await this.confirm.ask('Importar ' + fresh.length + ' de ' + rows.length + ' entradas de “' + JSON.parse(text).name + '”? Duplicatas serão ignoradas.')) return;
      this.service.save(fresh);
      this.reload();
      this.query.set(''); this.kind.set(''); this.origin.set('');
      this.checked.set(new Set(fresh.map(e => e.key)));
      this.message = fresh.length + ' entradas importadas e selecionadas.';
    } catch { this.message = 'Falha na importação. Confira o formato e o tamanho do JSON (até 10 MB).'; }
  }

  async apply() {
    const dest = this.targets.find(d => d.key === this.target);
    const rows = this.selected();
    if (!dest || !rows.length || !await this.confirm.ask('Adicionar ' + rows.length + ' entradas ao repertório de ' + dest.label + '?')) return;
    try {
      const count = this.service.append(dest, rows);
      this.reload();
      this.checked.set(new Set());
      this.message = count + ' entradas adicionadas. Duplicatas foram ignoradas.';
    } catch { this.message = 'Não foi possível atualizar o repertório de destino.'; }
  }
}
