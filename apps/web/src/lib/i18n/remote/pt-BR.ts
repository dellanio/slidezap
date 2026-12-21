const ptBR = {
  title: 'Remoto',
  onAir: 'No ar',
  reconnecting: 'Reconectando',
  connecting: 'Conectando',
  inRoom: (count: number) => `${count} na sala`,
  of: (total: number) => `de ${total}`,
  next: 'A seguir',
  lastSlide: 'Este é o último slide',
  notes: 'Notas do slide',
  noNotes: 'Sem notas neste slide.',
  reactions: (count: number) =>
    count === 1 ? '1 reação nos últimos 10 s' : `${count} reações nos últimos 10 s`,
  controls: 'Controles',
  blackout: 'Tela preta',
  blackoutOn: 'Ligada',
  poll: 'Votação',
  score: (up: number, down: number) => `${up} a ${down}`,
  qr: 'Ampliar QR',
  qrOn: 'Ampliado',
  pause: 'Pausar',
  paused: 'Pausado',
  back: 'Voltar',
  forward: 'Avançar',
  screenOffline: 'Telão sem conexão. Use o teclado ou o passador.',

  options: 'Opções',
  optionsTitle: 'Opções da sala',
  resetTimer: 'Zerar cronômetro',
  end: 'Encerrar sala',
  endTitle: 'Encerrar a sala?',
  endConfirm: 'Sim, encerrar agora',
  endWarning:
    'A plateia deixa de receber os slides e a sala não reabre. Os links continuam no ar por 7 dias.',

  wakeUnsupported:
    'Este navegador não segura a tela acesa. Desligue o bloqueio automático do celular.',
  understood: 'Entendi',

  endedTitle: 'Sala encerrada',
  endedText: 'Os links continuam no ar por 7 dias.',
  replacedTitle: 'Outro celular assumiu',
  replacedText: 'Para voltar a comandar daqui, gere outro QR do remoto no painel e leia de novo.',
  unauthorizedTitle: 'Celular não pareado',
  unauthorizedText:
    'No painel, na sala aberta, gere o QR do remoto e leia com a câmera deste celular.',
  missingTitle: 'Sala não encontrada',
  missingText: 'Confira no painel se a sala está aberta e gere outro QR do remoto.',
  goneTitle: 'Sala fora do ar',
  goneText: 'Abra uma sala nova no painel e gere o QR do remoto.',
  pairFailedTitle: 'Não deu para parear',
  pairExpired: 'Este QR venceu ou já foi usado. No painel, gere outro QR do remoto e leia de novo.',
  pairOffline: 'Sem conexão. Confira a internet do celular e tente de novo.',
  retry: 'Tentar de novo',
};

export type Messages = typeof ptBR;
export default ptBR;
