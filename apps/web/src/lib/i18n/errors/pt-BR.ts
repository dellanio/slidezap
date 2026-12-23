import type { ErrorCode } from '@slidezap/protocol';

const ptBR: Record<ErrorCode, string> = {
  invalid_input: 'Algum dado não foi aceito. Confira os campos e tente de novo.',
  unauthenticated: 'Sua sessão terminou. Entre de novo para continuar.',
  email_not_verified: 'Falta confirmar o e-mail. Abra o link que enviamos e tente de novo.',
  waitlist: 'Sua conta está na lista de espera. Aguarde o convite para continuar.',
  check_failed: 'A verificação não foi aceita. Tente de novo.',
  blocked: 'Esta conta foi bloqueada. Fale com quem mantém o site.',
  forbidden: 'Você não tem acesso a isto. Entre com a conta certa e tente de novo.',
  not_found: 'Não achamos o que você procurou. Confira o endereço ou o código.',
  conflict: 'Isto mudou em outro lugar. Recarregue a página e tente de novo.',
  deck_limit: 'Você já tem o máximo de apresentações. Apague uma para enviar outra.',
  room_already_live: 'Já existe uma sala no ar. Encerre a sala aberta antes de abrir outra.',
  images_missing: 'Faltam imagens dos slides. Escolha o mesmo PDF para completar o envio.',
  gone: 'Isto não está mais no ar. Volte ao início.',
  account_deleting: 'Esta conta está sendo excluída. Não é mais possível usá-la.',
  too_large: 'O arquivo passa do limite de tamanho. Reduza o PDF e envie de novo.',
  unsupported_media: 'Este tipo de arquivo não é aceito. Envie um PDF.',
  pin_invalid: 'PIN incorreto. Confira o número na tela do apresentador.',
  pin_expired: 'O PIN venceu. Gere um novo na tela do apresentador.',
  rate_limited: 'Muitas tentativas em pouco tempo. Espere um minuto e tente de novo.',
  rooms_day_limit: 'Você atingiu o limite de salas de hoje. Tente de novo amanhã.',
  internal: 'Algo falhou do nosso lado. Tente de novo em instantes.',
  quota_reached: 'O limite gratuito de hoje acabou. Salas novas voltam às 21h de Brasília.',
  unavailable: 'O serviço está fora do ar por um momento. Tente de novo em instantes.',
};

export type Messages = typeof ptBR;
export default ptBR;
