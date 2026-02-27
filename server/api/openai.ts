import OpenAI from 'openai';
import { createError, sendStream, setResponseHeader } from 'h3';

interface Message {
    role: 'assistant' | 'user' | 'system'
    content: string
}

export default defineEventHandler(async (event) => {
    // Netlify AI Gateway automatically provides OPENAI_API_KEY and OPENAI_BASE_URL
    const openai = new OpenAI();

    const previousMessages = await readBody(event);
    let messages: Message[];

    try {
        messages = typeof previousMessages === 'string'
            ? JSON.parse(previousMessages)
            : previousMessages;
    } catch (error) {
        throw createError({
            statusCode: 400,
            statusMessage: 'Invalid OpenAI request payload.'
        });
    }

    if (!Array.isArray(messages) || messages.length === 0) {
        throw createError({
            statusCode: 400,
            statusMessage: 'OpenAI messages must be a non-empty array.'
        });
    }

    const stream = await openai.responses.create({
        model: "gpt-5.2",
        input: messages,
        stream: true,
    });

    setResponseHeader(event, 'Content-Type', 'text/plain; charset=utf-8');
    setResponseHeader(event, 'Cache-Control', 'no-cache');

    const readable = new ReadableStream<Uint8Array>({
        async start(controller) {
            try {
                for await (const event of stream) {
                    if (event.type === 'response.output_text.delta') {
                        controller.enqueue(new TextEncoder().encode(event.delta));
                    }
                }
                controller.close();
            } catch (error) {
                controller.error(error);
            }
        }
    });

    return sendStream(event, readable);
});
