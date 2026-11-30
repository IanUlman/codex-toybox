import { apiRequest, model } from './openai.mjs';

for (const [type, payload] of [
  ['connectivity', undefined],
  ['minimal-generation', { model, input: 'Reply only with OK.', store: false }]
]) {
  try {
    await apiRequest(type, payload);
    console.log(type + ' passed.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
