/** Os nove grupos do IPCA, na ordem do IBGE, com nomes do dia a dia. */
export const GROUP_NAMES = ['Comida', 'Casa e contas', 'Móveis e eletros', 'Roupa', 'Transporte', 'Saúde', 'Lazer e serviços', 'Estudo', 'Celular e internet'];

/** Cestas de exemplo, em reais por mês. São suposições para começar a brincar, não uma pesquisa. */
export const BASKETS: Array<{ id: string; name: string; spending: number[] | null }> = [
  { id: 'estudante', name: 'Estudante', spending: [550, 480, 20, 80, 260, 60, 200, 90, 60] },
  { id: 'familia', name: 'Filhos na escola', spending: [1400, 900, 120, 250, 800, 500, 400, 1300, 200] },
  { id: 'aposentado', name: 'Aposentado', spending: [900, 700, 80, 60, 200, 1200, 250, 0, 100] },
  // Sem gasto próprio, usa os pesos oficiais.
  { id: 'brasil', name: 'Média do Brasil', spending: null },
];
