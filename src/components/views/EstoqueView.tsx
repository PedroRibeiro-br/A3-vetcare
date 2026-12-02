import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Minus,
  Pencil,
  Plus,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { StockItem, UnidadeEstoque } from '../../types';
import {
  onlyDigits,
  validateEntityName,
  validateNonNegativeInt,
} from '../../utils/validation';

interface EstoqueViewProps {
  items: StockItem[];
  onAddItem: (item: Omit<StockItem, 'id'>) => void;
  onUpdateItem: (item: StockItem) => void;
  onDeleteItem: (id: string) => void;
  onAdjustQuantity: (id: string, delta: number) => void;
}

const ITEMS_PER_PAGE = 5;

const EMPTY_FORM: Omit<StockItem, 'id'> = {
  produto: '',
  categoria: 'Medicamentos',
  quantidade: 10,
  unidade: 'Unidade',
  estoqueMinimo: 5,
};

function getStockStatus(item: StockItem) {
  if (item.quantidade <= 0) {
    return { label: 'Sem estoque', color: 'text-red-700', Icon: XCircle };
  }
  if (item.quantidade <= item.estoqueMinimo) {
    return { label: 'Estoque baixo', color: 'text-amber-700', Icon: AlertTriangle };
  }
  return { label: 'Em estoque', color: 'text-[#16A34A]', Icon: CheckCircle2 };
}

export const EstoqueView: React.FC<EstoqueViewProps> = ({
  items,
  onAddItem,
  onUpdateItem,
  onDeleteItem,
  onAdjustQuantity,
}) => {
  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<StockItem, 'id'>>(EMPTY_FORM);
  const [quantidadeInput, setQuantidadeInput] = useState('10');
  const [estoqueMinimoInput, setEstoqueMinimoInput] = useState('5');
  const [formError, setFormError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Todos' | 'Em estoque' | 'Baixo'>('Todos');
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<StockItem | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchesSearch =
        !q ||
        item.produto.toLowerCase().includes(q) ||
        item.categoria.toLowerCase().includes(q) ||
        item.unidade.toLowerCase().includes(q);
      const isLow = item.quantidade <= item.estoqueMinimo;
      const matchesStatus =
        statusFilter === 'Todos' ||
        (statusFilter === 'Em estoque' && !isLow) ||
        (statusFilter === 'Baixo' && isLow);
      return matchesSearch && matchesStatus;
    });
  }, [items, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE);

  const openCreateForm = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setQuantidadeInput(String(EMPTY_FORM.quantidade));
    setEstoqueMinimoInput(String(EMPTY_FORM.estoqueMinimo));
    setFormError('');
    setMode('form');
  };

  const openEditForm = (item: StockItem) => {
    setEditingId(item.id);
    setForm({
      produto: item.produto,
      categoria: item.categoria,
      quantidade: item.quantidade,
      unidade: item.unidade,
      estoqueMinimo: item.estoqueMinimo,
    });
    setQuantidadeInput(String(item.quantidade));
    setEstoqueMinimoInput(String(item.estoqueMinimo));
    setFormError('');
    setMode('form');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const prodRes = validateEntityName(form.produto, 'Nome do Produto', true, 2, 120);
    if (!prodRes.valid) {
      setFormError(prodRes.error ?? 'Informe um nome válido para o produto.');
      return;
    }

    const qtdRes = validateNonNegativeInt(quantidadeInput, 'Quantidade Atual');
    if (!qtdRes.valid) {
      setFormError(qtdRes.error ?? 'Informe uma quantidade válida.');
      return;
    }

    const minRes = validateNonNegativeInt(estoqueMinimoInput, 'Estoque Mínimo');
    if (!minRes.valid) {
      setFormError(minRes.error ?? 'Informe um estoque mínimo válido.');
      return;
    }

    const payload: Omit<StockItem, 'id'> = {
      ...form,
      produto: prodRes.formatted,
      quantidade: qtdRes.value,
      estoqueMinimo: minRes.value,
    };
    if (editingId) {
      onUpdateItem({ id: editingId, ...payload });
    } else {
      onAddItem(payload);
    }
    setMode('list');
  };

  if (mode === 'form') {
    return (
      <div className="space-y-6 max-w-2xl">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMode('list')}
            aria-label="Voltar para estoque"
            className="p-2 rounded-lg hover:bg-slate-100 text-slate-800 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-display text-2xl font-bold text-slate-900 uppercase tracking-tight">
            {editingId ? 'Editar Produto' : 'Cadastrar Produto'}
          </h1>
        </div>

        <form onSubmit={handleSave} className="space-y-4 bg-white border border-slate-200 rounded-2xl p-6" noValidate>
          <div>
            <label htmlFor="est-prod" className="block text-sm font-medium text-slate-800 mb-1">
              Nome do Produto <span className="text-red-600">*</span>
            </label>
            <input
              id="est-prod"
              type="text"
              required
              maxLength={120}
              value={form.produto}
              onChange={(e) => {
                setForm((p) => ({ ...p, produto: e.target.value }));
                if (formError) setFormError('');
              }}
              placeholder="Ex: Vacina Antirrábica"
              className="w-full h-10 px-3.5 rounded-lg border border-[#2E734B]/55 text-sm focus:outline-none focus:border-[#2E734B]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="est-cat" className="block text-sm font-medium text-slate-800 mb-1">
                Categoria
              </label>
              <select
                id="est-cat"
                value={form.categoria}
                onChange={(e) => setForm((p) => ({ ...p, categoria: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg border border-[#2E734B]/55 bg-white text-sm focus:outline-none focus:border-[#2E734B]"
              >
                <option value="Imunização">Imunização</option>
                <option value="Medicamentos">Medicamentos</option>
                <option value="Nutrição">Nutrição</option>
                <option value="Hospitalar">Hospitalar</option>
                <option value="Prevenção">Prevenção</option>
              </select>
            </div>

            <div>
              <label htmlFor="est-uni" className="block text-sm font-medium text-slate-800 mb-1">
                Unidade
              </label>
              <select
                id="est-uni"
                value={form.unidade}
                onChange={(e) =>
                  setForm((p) => ({ ...p, unidade: e.target.value as UnidadeEstoque }))
                }
                className="w-full h-10 px-3 rounded-lg border border-[#2E734B]/55 bg-white text-sm focus:outline-none focus:border-[#2E734B]"
              >
                <option value="Dose">Dose</option>
                <option value="Kg">Kg</option>
                <option value="Frasco">Frasco</option>
                <option value="Caixa">Caixa</option>
                <option value="Unidade">Unidade</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="est-qtd" className="block text-sm font-medium text-slate-800 mb-1">
                Quantidade Atual <span className="text-red-600">*</span>
              </label>
              <input
                id="est-qtd"
                type="text"
                inputMode="numeric"
                required
                maxLength={6}
                value={quantidadeInput}
                onChange={(e) => {
                  setQuantidadeInput(onlyDigits(e.target.value).slice(0, 6));
                  if (formError) setFormError('');
                }}
                placeholder="0"
                className="w-full h-10 px-3.5 rounded-lg border border-[#2E734B]/55 text-sm tabular-nums focus:outline-none focus:border-[#2E734B]"
              />
            </div>

            <div>
              <label htmlFor="est-min" className="block text-sm font-medium text-slate-800 mb-1">
                Estoque Mínimo (Alerta) <span className="text-red-600">*</span>
              </label>
              <input
                id="est-min"
                type="text"
                inputMode="numeric"
                required
                maxLength={6}
                value={estoqueMinimoInput}
                onChange={(e) => {
                  setEstoqueMinimoInput(onlyDigits(e.target.value).slice(0, 6));
                  if (formError) setFormError('');
                }}
                placeholder="0"
                className="w-full h-10 px-3.5 rounded-lg border border-[#2E734B]/55 text-sm tabular-nums focus:outline-none focus:border-[#2E734B]"
              />
            </div>
          </div>

          {formError && (
            <p role="alert" className="text-sm font-medium text-red-600">
              {formError}
            </p>
          )}

          <div className="pt-3 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setMode('list')}
              className="px-5 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 rounded-lg bg-[#58A477] hover:bg-[#2E734B] text-white text-sm font-semibold cursor-pointer"
            >
              Salvar
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Row (Image 8) */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">Estoque</h1>
        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#58A477] hover:bg-[#2E734B] text-white font-display text-sm font-semibold uppercase tracking-wide transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Cadastrar Produto
        </button>
      </div>

      {/* Filters & Search Bar (Image 8) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          {(['Todos', 'Em estoque', 'Baixo'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStatusFilter(st);
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === st
                  ? 'bg-white text-[#2E734B] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'Baixo' ? 'Estoque baixo' : st}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Buscar por produto, categoria..."
            aria-label="Buscar no estoque"
            className="w-full h-10 pl-10 pr-4 rounded-lg bg-slate-100 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:bg-white focus:border-[#2E734B]"
          />
        </div>
      </div>

      {/* Table (Image 8) */}
      <div className="overflow-x-auto">
        <div className="min-w-[640px]">
          <div className="grid grid-cols-12 px-5 py-2.5 text-sm font-bold text-slate-900">
            <div className="col-span-4">Produto</div>
            <div className="col-span-2 text-center">Quantidade</div>
            <div className="col-span-2 text-center">Unidade</div>
            <div className="col-span-2">Status</div>
            <div className="col-span-2 text-right">Ações</div>
          </div>

          <div className="rounded-2xl border-2 border-slate-400/70 bg-slate-100/80 divide-y divide-slate-200 overflow-hidden">
            {paginated.length === 0 ? (
              <div className="py-12 px-6 text-center space-y-3">
                <p className="text-sm text-slate-600">Nenhum produto encontrado no estoque.</p>
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#2E734B] text-white text-sm font-semibold cursor-pointer"
                >
                  Cadastrar Produto
                </button>
              </div>
            ) : (
              paginated.map((item) => {
                const status = getStockStatus(item);
                const StatusIcon = status.Icon;
                return (
                  <div
                    key={item.id}
                    className="grid grid-cols-12 items-center px-5 py-3.5 text-sm text-slate-800 hover:bg-white/75 transition-colors"
                  >
                    <div className="col-span-4 min-w-0 pr-2">
                      <div className="font-medium text-slate-900 truncate">{item.produto}</div>
                      <div className="text-xs text-slate-500">{item.categoria}</div>
                    </div>

                    <div className="col-span-2 flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => onAdjustQuantity(item.id, -1)}
                        aria-label={`Diminuir quantidade de ${item.produto}`}
                        className="w-6 h-6 rounded border border-slate-300 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-700 cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="font-mono font-semibold text-slate-900 w-8 text-center tabular-nums">
                        {item.quantidade}
                      </span>
                      <button
                        type="button"
                        onClick={() => onAdjustQuantity(item.id, 1)}
                        aria-label={`Aumentar quantidade de ${item.produto}`}
                        className="w-6 h-6 rounded border border-slate-300 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-700 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="col-span-2 text-center text-slate-700">{item.unidade}</div>

                    <div className={`col-span-2 flex items-center gap-1.5 font-medium ${status.color}`}>
                      <StatusIcon className="w-4 h-4 shrink-0" />
                      <span className="whitespace-nowrap">{status.label}</span>
                    </div>

                    <div className="col-span-2 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => openEditForm(item)}
                        aria-label={`Editar ${item.produto}`}
                        className="p-2 rounded-lg text-slate-700 hover:text-[#2E734B] hover:bg-white transition-colors cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        aria-label={`Excluir ${item.produto}`}
                        className="p-2 rounded-lg text-slate-700 hover:text-red-600 hover:bg-white transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Pagination (Image 8) */}
      <div className="flex items-center justify-center gap-2 pt-2">
        <button
          type="button"
          onClick={() => setPage((p) => Math.max(1, p - 1))}
          disabled={safePage === 1}
          aria-label="Página anterior"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-default"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((num) => (
          <button
            key={num}
            type="button"
            onClick={() => setPage(num)}
            className={`w-9 h-9 rounded-lg text-sm font-semibold tabular-nums transition-colors cursor-pointer ${
              safePage === num
                ? 'bg-[#58A477] text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {num}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          disabled={safePage === totalPages}
          aria-label="Próxima página"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-default"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-stock-title"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6 space-y-4">
            <h2 id="delete-stock-title" className="font-display text-lg font-bold text-slate-900">
              Remover item do estoque?
            </h2>
            <p className="text-sm text-slate-600">
              Deseja excluir <strong>{deleteTarget.produto}</strong> do controle de estoque?
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteItem(deleteTarget.id);
                  setDeleteTarget(null);
                }}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
