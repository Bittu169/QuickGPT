
import OpenAI from "openai";

const openai = new OpenAI({
    apiKey: process.env.GEMINI_API_KEY,

    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",

    // Retry temporary Gemini server errors
    maxRetries: 5,

    // Request timeout: 60 seconds
    timeout: 60000,
});

export default openai;
