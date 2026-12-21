const ptBR = {
  headTitle: 'SlideZap: sua plateia acompanha o slide',
  howItWorks: 'Como funciona',
  signIn: 'Entrar',
  headline: 'Sua plateia acompanha o slide e leva os links.',
  lead: 'Suba o PDF, abra a sala e comande tudo pelo celular. Quem assiste entra pelo QR, sem criar conta.',
  create: 'Criar apresentação',
  codeLabel: 'Tenho um código',
  codeSubmit: 'Entrar na sala',
  codeAmbiguous: 'O código não usa 0, O, 1, I nem L. Confira no telão.',
  codeInvalid: 'O código tem só letras e números. Confira no telão.',
  codeLength: 'O código tem 4 caracteres. Confira no telão.',
  exampleSlideTitle: 'Sombra é infraestrutura',
  steps: {
    upload: { title: 'Suba o PDF', text: 'Os slides e os links saem do arquivo.' },
    open: { title: 'Abra a sala', text: 'Um QR leva a plateia para o slide.' },
    control: { title: 'Comande pelo celular', text: 'Avance, aponte e abra votações.' },
  },
  free: 'Grátis e sem anúncio.',
  privacyTitle: 'Política de privacidade',
  termsTitle: 'Termos de uso',
  reportTitle: 'Denunciar uma sala',
  maintainer: (email: string) => `Quem mantém o site: ${email || 'contato em definição'}`,
};

export type Messages = typeof ptBR;
export default ptBR;
