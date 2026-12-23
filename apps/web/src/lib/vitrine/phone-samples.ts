/** One made-up slide of each kind, for the development gallery and for the tests. */
import type { PhoneContent } from '@slidezap/protocol';

export const PHONE_SAMPLES: readonly PhoneContent[] = [
  {
    kind: 'cover',
    title: 'Café da Praça',
    subtitle: 'O plano para 2027',
    text: 'Reunião com a equipe, dezembro de 2026',
  },
  {
    kind: 'topics',
    title: 'Por que os clientes voltam',
    items: [
      {
        text: 'Atendimento pelo nome',
        detail: ['A fila anda: o pedido sai em poucos minutos'],
      },
      { text: 'Pão quente às 7h e às 16h', detail: ['Os dois horários de mais movimento'] },
      { text: 'Mesa na calçada' },
      { text: 'Preço na porta' },
    ],
  },
  {
    kind: 'number',
    value: '68%',
    text: 'dos pedidos já chegam pelo celular',
    note: 'Fonte: caixa da loja, novembro de 2026',
  },
  {
    kind: 'text',
    title: 'A varanda abre em março',
    paragraphs: ['São 24 lugares novos, de frente para a praça. A obra começa em janeiro.'],
    photo: { x: 0.5, y: 0, w: 0.5, h: 1 },
  },
  {
    kind: 'table',
    title: 'Metas do primeiro semestre',
    head: ['Meta', 'Hoje', 'Junho', 'Quem cuida'],
    rows: [
      { name: 'Pedidos por dia', cells: ['310', '400', 'Ana'] },
      { name: 'Espera na fila', cells: ['6 min', '4 min', 'Bruno'] },
      { name: 'Avaliação', cells: ['4,6', '4,8', 'Carla'] },
      { name: 'Sobra de pão', cells: ['9%', '5%', 'Davi'] },
    ],
  },
  {
    kind: 'chart',
    title: 'Vendas por mês, em mil reais',
    points: [
      { name: 'Jul', value: 42, label: '42' },
      { name: 'Ago', value: 45, label: '45' },
      { name: 'Set', value: 51, label: '51' },
      { name: 'Out', value: 58, label: '58' },
      { name: 'Nov', value: 66, label: '66' },
    ],
  },
  {
    kind: 'sides',
    title: 'O que muda no balcão',
    sides: [
      { name: 'Antes', items: ['Pedido anotado no papel', 'Pagamento só no fim', 'Fila única'] },
      { name: 'Depois', items: ['Pedido pelo celular', 'Pagamento na mesa', 'Fila de retirada'] },
    ],
  },
  {
    kind: 'quote',
    text: 'Eu venho pelo café e fico porque sabem o meu nome.',
    author: 'Dona Lúcia, cliente desde 2019',
  },
  {
    kind: 'topics',
    title: 'Como o pedido anda',
    numbered: true,
    items: [
      { text: 'Cliente pede' },
      { text: 'Cozinha recebe' },
      { text: 'Balcão confere' },
      { text: 'Cliente retira' },
    ],
  },
  {
    kind: 'text',
    title: 'Sobre a mudança de endereço da cozinha',
    paragraphs: [
      'A cozinha sai do porão e sobe para o térreo, ao lado do balcão, com janela para a rua.',
      'Durante a obra, o pão vem da loja do centro duas vezes por dia, antes das 7h e das 16h.',
    ],
    note: 'As datas dependem da licença da prefeitura.',
  },
  {
    kind: 'table',
    title: 'Calendário de plantio',
    head: ['Mês', 'Plantar', 'Colher'],
    rows: [
      { name: 'Março', cells: ['Alface', 'Maio'] },
      { name: 'Agosto', cells: ['Tomate', 'Novembro'] },
      { name: 'Outubro', cells: ['Manjericão', 'Dezembro'] },
    ],
  },
  {
    kind: 'topics',
    title: 'Responsabilidades compartilhadas entre as equipes de atendimento e de produção',
    lead: 'Para cada turno, combinem antes:',
    items: [
      { text: 'Quem abre a loja e confere o caixa do dia anterior com a gerência' },
      { text: 'Quem recebe os fornecedores e anota o que faltou na entrega' },
      { text: 'Quem responde às mensagens dos clientes durante o horário de pico' },
      { text: 'Quem fecha a cozinha, desliga os fornos e confere as geladeiras' },
      { text: 'Quem leva as sobras para a doação' },
      { text: 'Quem avisa a equipe da noite' },
      { text: 'Quem limpa a máquina de café' },
    ],
  },
  {
    kind: 'chart',
    title: 'O que mais sai',
    points: [
      { name: 'Café coado', value: 1240, label: '1.240' },
      { name: 'Pão na chapa', value: 980, label: '980' },
      { name: 'Bolo de fubá', value: 412, label: '412' },
      { name: 'Suco de laranja', value: 96, label: '96' },
    ],
    note: 'Unidades por semana',
  },
];

/** A slide with a drawing on its right half. */
export const SAMPLE_IMAGE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="#fff"/><rect x="640" width="640" height="720" fill="#f3b07c"/><circle cx="1010" cy="250" r="90" fill="#ffe3a8"/><path d="M640 520 830 330 960 450 1090 300 1280 500V720H640z" fill="#7a3b52"/><path d="M640 620 800 500 1000 610 1140 520 1280 610V720H640z" fill="#3a1d33"/></svg>',
)}`;
