import Resolver from '@forge/resolver';
import { chat } from '@forge/llm';
import assistantService from './assistantService.js';

const resolver = new Resolver();

resolver.define('getText', () => {
    return 'Hello world!';
});

resolver.define('generateAssistantResponse', async ({ payload }) => (
    assistantService.generateAssistantReply(payload, chat)
));

export const handler = resolver.getDefinitions();
