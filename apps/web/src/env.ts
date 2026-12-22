import { defineEnvVars } from '@sveltejs/kit/env';
import { setting, type ConfigName } from './lib/config.ts';

function build(name: ConfigName) {
  return {
    public: true,
    static: true,
    schema: (value: string | undefined): string => setting(name, value),
  };
}

export const variables = defineEnvVars({
  PUBLIC_FIREBASE_PROJECT_ID: build('PUBLIC_FIREBASE_PROJECT_ID'),
  PUBLIC_FIREBASE_API_KEY: build('PUBLIC_FIREBASE_API_KEY'),
  PUBLIC_FIREBASE_AUTH_DOMAIN: build('PUBLIC_FIREBASE_AUTH_DOMAIN'),
  PUBLIC_FIREBASE_APP_ID: build('PUBLIC_FIREBASE_APP_ID'),
  PUBLIC_FIREBASE_AUTH_EMULATOR: build('PUBLIC_FIREBASE_AUTH_EMULATOR'),
  PUBLIC_GOOGLE_LOGIN: build('PUBLIC_GOOGLE_LOGIN'),
  APP_ORIGIN: build('APP_ORIGIN'),
  SERVER_PLACE: build('SERVER_PLACE'),
  SERVER_PLACE_EN: build('SERVER_PLACE_EN'),
  IMAGES_PLACE: build('IMAGES_PLACE'),
  IMAGES_PLACE_EN: build('IMAGES_PLACE_EN'),
  CONTACT_EMAIL: build('CONTACT_EMAIL'),
});
