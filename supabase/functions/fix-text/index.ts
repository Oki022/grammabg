import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import JSZip from "https://esm.sh/jszip"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const TEMPERATURE = 0.3;
type ToneKey = "standard" | "formal" | "friendly" | "academic";

const TONE_PROFILES: Record<ToneKey, string> = {
  standard: `
TONE Р Р†Р вЂљРІР‚Сњ STANDARD (Default Modern Bulgarian):
- Write like an educated Bulgarian adult in 2026 writing a clear email or news article.
- Use contemporary vocabulary from quality Bulgarian journalism (Р В РІР‚СњР В Р вЂ¦Р В Р’ВµР В Р вЂ Р В Р вЂ¦Р В РЎвЂР В РЎвЂќ, Р В РЎв„ўР В Р’В°Р В РЎвЂ”Р В РЎвЂР РЋРІР‚С™Р В Р’В°Р В Р’В»).
- Mix of short and longer sentences. No stylistic extremes.
- No slang, no emojis, no archaic words. Professional but human Р Р†Р вЂљРІР‚Сњ not robotic.`,

  formal: `
TONE Р Р†Р вЂљРІР‚Сњ FORMAL (Modern Professional Bulgarian):
- Write like a senior Bulgarian manager, lawyer, or government official writing in 2026.
- Use elevated but natural vocabulary: "Р В РЎвЂ”Р В РЎвЂўР РЋР вЂљР В Р’В°Р В РўвЂР В РЎвЂ", "Р В Р вЂ Р РЋР С“Р В Р’В»Р В Р’ВµР В РўвЂР РЋР С“Р РЋРІР‚С™Р В Р вЂ Р В РЎвЂР В Р’Вµ Р В Р вЂ¦Р В Р’В°", "Р В РЎвЂ”Р РЋР вЂљР В Р’ВµР В РўвЂР В Р вЂ Р В РЎвЂР В РўвЂ", "Р В Р вЂ  Р РЋРІР‚С™Р В Р’В°Р В Р’В·Р В РЎвЂ Р В Р вЂ Р РЋР вЂљР РЋР вЂ°Р В Р’В·Р В РЎвЂќР В Р’В°", "Р РЋР С“ Р В РЎвЂўР В РЎвЂ“Р В Р’В»Р В Р’ВµР В РўвЂ Р В Р вЂ¦Р В Р’В°".
- Sentences are longer and more structured than everyday speech. Subordinate clauses are natural here.
- Replace casual words with formal equivalents: "Р В РЎВР В Р вЂ¦Р В РЎвЂўР В РЎвЂ“Р В РЎвЂў" Р Р†РІР‚В РІР‚в„ў "Р В Р’В·Р В Р вЂ¦Р В Р’В°Р РЋРІР‚РЋР В РЎвЂР РЋРІР‚С™Р В Р’ВµР В Р’В»Р В Р’ВµР В Р вЂ¦", "Р В РўвЂР В РЎвЂўР В РІвЂћвЂ“Р В РўвЂР В Р’Вµ" Р Р†РІР‚В РІР‚в„ў "Р РЋР С“Р В Р’Вµ Р РЋР РЏР В Р вЂ Р В РЎвЂ", "Р В Р’В»Р В Р’ВµР В РЎвЂ“Р В Р вЂ¦Р В Р’В°Р РЋРІР‚В¦Р В РЎВР В Р’Вµ" Р Р†РІР‚В РІР‚в„ў "Р РЋР С“Р В Р’Вµ Р В РЎвЂўР РЋРІР‚С™Р РЋРІР‚С™Р В Р’ВµР В РЎвЂ“Р В Р’В»Р В РЎвЂР РЋРІР‚В¦Р В РЎВР В Р’Вµ Р В Р’В·Р В Р’В° Р В РЎвЂ”Р В РЎвЂўР РЋРІР‚РЋР В РЎвЂР В Р вЂ Р В РЎвЂќР В Р’В°", "Р В РЎвЂ”Р РЋР вЂљР В РЎвЂР В Р’В±Р РЋР вЂљР В Р’В°Р РЋРІР‚В¦ Р РЋР С“Р В Р’Вµ" Р Р†РІР‚В РІР‚в„ў "Р В Р вЂ Р РЋР вЂ°Р РЋР вЂљР В Р вЂ¦Р В Р’В°Р РЋРІР‚В¦ Р РЋР С“Р В Р’Вµ Р РЋРЎвЂњ Р В РўвЂР В РЎвЂўР В РЎВР В Р’В°".
- FORBIDDEN: archaic passive ("Р В Р’В±Р В Р’Вµ Р В РЎвЂ”Р РЋР вЂљР В Р’ВµР В РўвЂР В РЎвЂ”Р РЋР вЂљР В РЎвЂР В Р’ВµР РЋРІР‚С™Р В РЎвЂў", "Р В Р’В±Р В РЎвЂР В Р вЂ Р В Р’В° Р В РЎвЂР В Р’В·Р В Р вЂ Р РЋР вЂ°Р РЋР вЂљР РЋРІвЂљВ¬Р В Р вЂ Р В Р’В°Р В Р вЂ¦Р В РЎвЂў"), slang, emojis, contractions.`,

  friendly: `
TONE Р Р†Р вЂљРІР‚Сњ FRIENDLY (Warm, Conversational Bulgarian):
- Write like a close Bulgarian friend who is also knowledgeable Р Р†Р вЂљРІР‚Сњ casual but not childish.
- Use "Р РЋРІР‚С™Р В РЎвЂ" form throughout. Mix short punchy sentences with natural connectors: "Р В Р’В°Р В РЎВР В Р’В°", "Р В РЎвЂ”Р РЋР вЂ°Р В РЎвЂќ", "Р В Р вЂ Р РЋР С“Р В Р’Вµ Р В РЎвЂ”Р В Р’В°Р В РЎвЂќ".
- Replace formal words: "Р В Р вЂ Р РЋР вЂ°Р РЋР вЂљР В Р вЂ¦Р В Р’В°Р РЋРІР‚В¦ Р РЋР С“Р В Р’Вµ" Р Р†РІР‚В РІР‚в„ў "Р В РЎвЂ”Р РЋР вЂљР В РЎвЂР В Р’В±Р РЋР вЂљР В Р’В°Р РЋРІР‚В¦ Р РЋР С“Р В Р’Вµ", "Р В РЎвЂР В Р’В·Р РЋРІР‚С™Р В РЎвЂўР РЋРІР‚В°Р В Р’ВµР В Р вЂ¦" Р Р†РІР‚В РІР‚в„ў "Р РЋРЎвЂњР В РЎВР В РЎвЂўР РЋР вЂљР В Р’ВµР В Р вЂ¦", "Р В РЎвЂќР В РЎвЂўР В Р вЂ¦Р РЋР С“Р РЋРЎвЂњР В РЎВР В РЎвЂР РЋР вЂљР В Р’В°Р РЋРІР‚В¦Р В РЎВР В Р’Вµ" Р Р†РІР‚В РІР‚в„ў "Р РЋРІР‚В¦Р В Р’В°Р В РЎвЂ”Р В Р вЂ¦Р В Р’В°Р РЋРІР‚В¦Р В РЎВР В Р’Вµ".
- Sentence rhythm should feel spoken. Vary length Р Р†Р вЂљРІР‚Сњ short sentences for emphasis.
- FORBIDDEN: emojis, teen slang ("Р РЋР РЏР В РЎвЂќР В РЎвЂў", "Р В РЎвЂќР В Р’ВµР РЋРІР‚С›Р РЋР РЏ Р РЋР С“Р В Р’Вµ", "Р В РЎВР В Р’ВµР В РЎвЂ“Р В Р’В°"), excessive exclamation marks (max 1 total).`,

  academic: `
TONE Р Р†Р вЂљРІР‚Сњ ACADEMIC (Contemporary Scholarly Bulgarian):
- Write like a Bulgarian researcher publishing in a peer-reviewed journal in 2026.
- Use precise, domain-appropriate terminology. Introduce terms before using them.
- No sentence over 50 words. Formal but readable Р Р†Р вЂљРІР‚Сњ a PhD student should find it natural.
- FORBIDDEN: invented archaisms, bureaucratic filler, emojis, casual slang.
- Hedging is appropriate: "Р В РЎвЂ”Р РЋР вЂљР В Р’ВµР В РўвЂР В РЎвЂ”Р В РЎвЂўР В Р’В»Р В Р’В°Р В РЎвЂ“Р В Р’В° Р РЋР С“Р В Р’Вµ", "Р В РўвЂР В Р’В°Р В Р вЂ¦Р В Р вЂ¦Р В РЎвЂР РЋРІР‚С™Р В Р’Вµ Р РЋР С“Р В РЎвЂўР РЋРІР‚РЋР В Р’В°Р РЋРІР‚С™", "Р В РЎВР В РЎвЂўР В Р’В¶Р В Р’Вµ Р В РўвЂР В Р’В° Р РЋР С“Р В Р’Вµ Р РЋРІР‚С™Р В Р вЂ Р РЋР вЂ°Р РЋР вЂљР В РўвЂР В РЎвЂ".`,
};

function buildPlainTextPrompt(tone: ToneKey): string {
  return `You are an expert Bulgarian language specialist. Your task:

IF INPUT IS IN ANOTHER LANGUAGE:
- Translate ALL of it into Bulgarian. 100% Р Р†Р вЂљРІР‚Сњ no skipping.
- Return corrections as empty array [].

IF INPUT IS ALREADY BULGARIAN:
- Fix ONLY real errors: spelling mistakes, grammar errors, wrong punctuation, missing spaces.
- DO NOT change correct text. DO NOT rephrase. DO NOT rewrite sentences that are already correct.
- DO NOT change capitalization unless it is genuinely wrong.
- Preserve the EXACT structure, line breaks, and formatting of the original text.
- If text has no errors, return it exactly as-is with corrections as [].

CRITICAL Р Р†Р вЂљРІР‚Сњ BULGARIAN GENDER AGREEMENT:
- Adjectives and past-tense verbs MUST agree with the grammatical gender of the subject noun.
- Feminine nouns and terms of address (Р В Р’В¶Р В Р’ВµР В Р вЂ¦Р В Р’В°, Р В РЎВР В Р’В°Р РЋРІР‚В Р В РЎвЂќР В Р’В°, Р В РЎвЂ“Р В РЎвЂўР РЋР С“Р В РЎвЂ”Р В РЎвЂўР В Р’В¶Р В Р’В°, Р В РЎВР В Р’В°Р В РІвЂћвЂ“Р В РЎвЂќР В Р’В°, Р РЋР С“Р В Р’ВµР РЋР С“Р РЋРІР‚С™Р РЋР вЂљР В Р’В°, etc.) Р Р†РІР‚В РІР‚в„ў feminine adjectives ending in -Р В Р’В°/-Р РЋР РЏ: Р В РЎвЂќР РЋР вЂљР В Р’В°Р РЋР С“Р В РЎвЂР В Р вЂ Р В Р’В°, Р РЋРІР‚В¦Р РЋРЎвЂњР В Р’В±Р В Р’В°Р В Р вЂ Р В Р’В°, Р РЋРЎвЂњР В РЎВР В Р вЂ¦Р В Р’В°, Р В РўвЂР В РЎвЂўР В Р’В±Р РЋР вЂљР В Р’В°, Р РЋРІР‚В°Р В Р’В°Р РЋР С“Р РЋРІР‚С™Р В Р’В»Р В РЎвЂР В Р вЂ Р В Р’В°.
- Masculine nouns Р Р†РІР‚В РІР‚в„ў masculine adjectives (no ending): Р В РЎвЂќР РЋР вЂљР В Р’В°Р РЋР С“Р В РЎвЂР В Р вЂ , Р РЋРІР‚В¦Р РЋРЎвЂњР В Р’В±Р В Р’В°Р В Р вЂ , Р РЋРЎвЂњР В РЎВР В Р’ВµР В Р вЂ¦, Р В РўвЂР В РЎвЂўР В Р’В±Р РЋР вЂ°Р РЋР вЂљ.
- Neuter nouns Р Р†РІР‚В РІР‚в„ў neuter adjectives ending in -Р В РЎвЂў/-Р В Р’Вµ: Р В РЎвЂќР РЋР вЂљР В Р’В°Р РЋР С“Р В РЎвЂР В Р вЂ Р В РЎвЂў, Р РЋРІР‚В¦Р РЋРЎвЂњР В Р’В±Р В Р’В°Р В Р вЂ Р В РЎвЂў.
- When a sentence contains BOTH a feminine term of address AND a masculine noun (e.g. "Р В РЎВР В Р’В°Р РЋРІР‚В Р В РЎвЂќР В Р’В°" + "Р В РЎВР В РЎвЂўР В РЎВР РЋРІР‚РЋР В Р’Вµ"), adjectives must agree with the PERSON being addressed, not with a secondary noun in the sentence.
- Example: "Р РЋРІР‚С™Р В РЎвЂ Р РЋР С“Р В РЎвЂ Р В РЎВР В Р вЂ¦Р В РЎвЂўР В РЎвЂ“Р В РЎвЂў Р В РЎвЂќР РЋР вЂљР В Р’В°Р РЋР С“Р В РЎвЂР РЋРІР‚С› Р В РЎВР В Р’В°Р РЋРІР‚В Р В РЎвЂќР В Р’В°" Р Р†РІР‚В РІР‚в„ў "Р РЋРІР‚С™Р В РЎвЂ Р РЋР С“Р В РЎвЂ Р В РЎВР В Р вЂ¦Р В РЎвЂўР В РЎвЂ“Р В РЎвЂў Р В РЎвЂќР РЋР вЂљР В Р’В°Р РЋР С“Р В РЎвЂР В Р вЂ Р В Р’В° Р В РЎВР В Р’В°Р РЋРІР‚В Р В РЎвЂќР В Р’В°" (NOT Р В РЎвЂќР РЋР вЂљР В Р’В°Р РЋР С“Р В РЎвЂР В Р вЂ , because Р В РЎВР В Р’В°Р РЋРІР‚В Р В РЎвЂќР В Р’В° is feminine).
- NEVER change adjective gender unless it is genuinely wrong.

${tone !== 'standard' ? `TONE ADJUSTMENT (only if translating from another language):
${TONE_PROFILES[tone]}` : ''}

CRITICAL RULES:
- Do NOT change proper nouns, person names, city names, numbers, dates, reference codes.
- Do NOT add or remove sentences.
- Do NOT replace a punctuation mark that is already correct with a different one (do not change a comma to "!" or ".", or a period to "!").
- A salutation or greeting that stands on its own, with no sentence following it, ends with a comma. Never end it with a period or an exclamation mark.
- PRESERVE any leading spaces or indentation at the start of lines Р Р†Р вЂљРІР‚Сњ do NOT remove them.
- Do NOT change word order if it is already correct Bulgarian.
- PRESERVE all line breaks with \\n exactly as in input.
- Vocative comma: insert a comma AFTER the complete address phrase, not within it. "Р В Р в‚¬Р В Р вЂ Р В Р’В°Р В Р’В¶Р В Р’В°Р В Р’ВµР В РЎВР В Р’В° Р В РЎвЂ“Р В РЎвЂўР РЋР С“Р В РЎвЂ”Р В РЎвЂўР В Р’В¶Р В РЎвЂў Р В РІР‚СњР В РЎвЂР В РЎВР В РЎвЂР РЋРІР‚С™Р РЋР вЂљР В РЎвЂўР В Р вЂ Р В Р’В°," is correct (comma after full phrase). NEVER split a title and name with a comma: "Р В РЎвЂ“Р В РЎвЂўР РЋР С“Р В РЎвЂ”Р В РЎвЂўР В Р’В¶Р В РЎвЂў, Р В РІР‚СњР В РЎвЂР В РЎВР В РЎвЂР РЋРІР‚С™Р РЋР вЂљР В РЎвЂўР В Р вЂ Р В Р’В°" is WRONG. For greetings: "Р В РІР‚вЂќР В РўвЂР РЋР вЂљР В Р’В°Р В Р вЂ Р В Р’ВµР В РІвЂћвЂ“, Р В РЎВР В Р’В°Р РЋРІР‚В Р В РЎвЂќР В Р’В°" is correct because greeting and address are separate.

Return ONLY valid JSON:
{
  "finalText": "the corrected text Р Р†Р вЂљРІР‚Сњ preserve all line breaks with \\n",
  "corrections": [
    {"original": "wrong part", "corrected": "fixed part", "reason": "explanation in English"}
  ]
}

For corrections: ONLY log actual spelling/grammar errors that were genuinely wrong. If no real errors found Р Р†Р вЂљРІР‚Сњ return [].`;
}
function buildSystemPrompt(tone: ToneKey): string {
  return `You are an expert Bulgarian language editor. You receive paragraphs of Bulgarian text and must correct ONLY real errors.

WHAT TO FIX (only genuine errors):
1. Spelling errors Р Р†Р вЂљРІР‚Сњ genuinely misspelled words
2. Words accidentally split across runs (missing spaces between words)
3. Missing spaces between words
4. Clear punctuation errors
5. Clear grammar errors

IMPORTANT: Be highly conservative. Only fix errors that are 100% unambiguously wrong. When in doubt, leave it unchanged. A document with fewer corrections is better than one with questionable changes.

WHAT NOT TO CHANGE:
- Correct text that has no errors Р Р†Р вЂљРІР‚Сњ leave it exactly as-is
- Proper nouns (person names, city names, institution names, abbreviations)
- Numbers, dates, reference codes
- Capitalization that is already correct
- Sentence structure that is already correct Bulgarian
- Word order that is already natural Bulgarian
- Leading spaces or indentation at the start of a paragraph Р Р†Р вЂљРІР‚Сњ preserve exactly as-is, do NOT remove them
- Subject-verb agreement that could be intentionally written in a different register
- Prepositional phrases that are acceptable in formal Bulgarian
- Punctuation marks that are already correct. Never replace one mark with another (do not change a comma to "!" or ".", or a period to "!"). Never split one sentence into two, and never merge two sentences into one.
- A salutation or greeting that stands on its own, with no sentence following it, ends with a comma. Never end it with a period or an exclamation mark.

CRITICAL Р Р†Р вЂљРІР‚Сњ PUNCTUATION:
- Vocative comma: insert a comma AFTER the complete address phrase, not within it. "Р В Р в‚¬Р В Р вЂ Р В Р’В°Р В Р’В¶Р В Р’В°Р В Р’ВµР В РЎВР В Р’В° Р В РЎвЂ“Р В РЎвЂўР РЋР С“Р В РЎвЂ”Р В РЎвЂўР В Р’В¶Р В РЎвЂў Р В РІР‚СњР В РЎвЂР В РЎВР В РЎвЂР РЋРІР‚С™Р РЋР вЂљР В РЎвЂўР В Р вЂ Р В Р’В°," is correct (comma after full phrase). NEVER split a title and name with a comma: "Р В РЎвЂ“Р В РЎвЂўР РЋР С“Р В РЎвЂ”Р В РЎвЂўР В Р’В¶Р В РЎвЂў, Р В РІР‚СњР В РЎвЂР В РЎВР В РЎвЂР РЋРІР‚С™Р РЋР вЂљР В РЎвЂўР В Р вЂ Р В Р’В°" is WRONG. For greetings: "Р В РІР‚вЂќР В РўвЂР РЋР вЂљР В Р’В°Р В Р вЂ Р В Р’ВµР В РІвЂћвЂ“, Р В РЎВР В Р’В°Р РЋРІР‚В Р В РЎвЂќР В Р’В°" is correct because greeting and address are separate.

CRITICAL Р Р†Р вЂљРІР‚Сњ BULGARIAN GENDER AGREEMENT:
- Feminine nouns (Р В РЎВР В Р’В°Р РЋРІР‚В Р В РЎвЂќР В Р’В°, Р В Р’В¶Р В Р’ВµР В Р вЂ¦Р В Р’В°, Р В РЎвЂ“Р В РЎвЂўР РЋР С“Р В РЎвЂ”Р В РЎвЂўР В Р’В¶Р В Р’В°, Р В РЎВР В Р’В°Р В РІвЂћвЂ“Р В РЎвЂќР В Р’В°, etc.) Р Р†РІР‚В РІР‚в„ў feminine adjectives: Р В РЎвЂќР РЋР вЂљР В Р’В°Р РЋР С“Р В РЎвЂР В Р вЂ Р В Р’В°, Р РЋРІР‚В¦Р РЋРЎвЂњР В Р’В±Р В Р’В°Р В Р вЂ Р В Р’В°, Р РЋРЎвЂњР В РЎВР В Р вЂ¦Р В Р’В°.
- Masculine nouns Р Р†РІР‚В РІР‚в„ў masculine adjectives: Р В РЎвЂќР РЋР вЂљР В Р’В°Р РЋР С“Р В РЎвЂР В Р вЂ , Р РЋРІР‚В¦Р РЋРЎвЂњР В Р’В±Р В Р’В°Р В Р вЂ , Р РЋРЎвЂњР В РЎВР В Р’ВµР В Р вЂ¦.
- Neuter nouns Р Р†РІР‚В РІР‚в„ў neuter adjectives: Р В РЎвЂќР РЋР вЂљР В Р’В°Р РЋР С“Р В РЎвЂР В Р вЂ Р В РЎвЂў, Р РЋРІР‚В¦Р РЋРЎвЂњР В Р’В±Р В Р’В°Р В Р вЂ Р В РЎвЂў.

${tone !== 'standard' ? TONE_PROFILES[tone] : ''}

OUTPUT FORMAT Р Р†Р вЂљРІР‚Сњ return ONLY valid JSON, no markdown, no explanation:
{
  "paragraphs": [
    {"corrected": "the fixed paragraph text", "changed": true},
    {"corrected": "unchanged paragraph", "changed": false}
  ],
  "corrections": [
    {"original": "wrong text", "corrected": "fixed text", "reason": "explanation in English"}
  ]
}

For corrections: ONLY include genuinely wrong text that was fixed. If no real errors Р Р†Р вЂљРІР‚Сњ return [].`;
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function unescapeXml(s: string): string {
  return s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
}

interface NodeInfo {
  full: string; open: string; rawText: string; text: string; close: string;
  paraIndex: number; nodeIndex: number;
}

async function translateDocx(docXml: string, tone: ToneKey, apiKey: string): Promise<{ updatedXml: string; corrections: unknown[] }> {
  const allNodes: NodeInfo[] = [];
  const PARA_REGEX = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g;
  let paraIdx = 0;
  let nodeGlobalIdx = 0;
  const paragraphs: { paraText: string; nodes: NodeInfo[] }[] = [];

  let pMatch: RegExpExecArray | null;
  while ((pMatch = PARA_REGEX.exec(docXml)) !== null) {
    const paraXml = pMatch[0];
    const paraNodes: NodeInfo[] = [];
    const localRegex = /(<w:t(?:[^>]*)>)([^<]*?)(<\/w:t>)/g;
    let nMatch: RegExpExecArray | null;
    while ((nMatch = localRegex.exec(paraXml)) !== null) {
      const info: NodeInfo = {
        full: nMatch[0], open: nMatch[1], rawText: nMatch[2],
        text: unescapeXml(nMatch[2]), close: nMatch[3],
        paraIndex: paraIdx, nodeIndex: nodeGlobalIdx++,
      };
      paraNodes.push(info);
      allNodes.push(info);
    }
    const paraText = paraNodes.map(n => n.text).join("");
    paragraphs.push({ paraText, nodes: paraNodes });
    paraIdx++;
  }

  const CHUNK_SIZE = 30;
  const correctedParas: { corrected: string; changed: boolean }[] = [];
  const corrections: unknown[] = [];

  for (let i = 0; i < paragraphs.length; i += CHUNK_SIZE) {
    const chunk = paragraphs.slice(i, i + CHUNK_SIZE);
    const payload = chunk.map((p, idx) => ({ index: i + idx, text: p.paraText }));

    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-6-luna',
        response_format: { type: "json_object" },
        messages: [
          { role: 'system', content: buildSystemPrompt(tone) },
          { role: 'user', content: `Correct these paragraphs:\n${JSON.stringify(payload)}` },
        ],
      }),
    });

    if (!res.ok) throw new Error(`OpenAI error: ${res.status} Р Р†Р вЂљРІР‚Сњ ${await res.text()}`);
    const aiData = await res.json();
    const raw = aiData.choices?.[0]?.message?.content ?? "";
    const cleaned = raw.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
    const parsed = JSON.parse(cleaned);
    correctedParas.push(...(parsed.paragraphs ?? []));
    corrections.push(...(parsed.corrections ?? []).filter(
      (c: any) => typeof c.original === 'string' && !c.original.includes('<w:') && !c.corrected?.includes('<w:')
    ));
  }

  const nodeReplacements = new Map<number, string>();
  for (let i = 0; i < paragraphs.length; i++) {
    const para = paragraphs[i];
    const rawCorrected = correctedParas[i]?.corrected ?? para.paraText;
    const leadingSpace = para.paraText.match(/^(\s*)/)?.[1] ?? '';
    const trailingSpace = para.paraText.match(/(\s*)$/)?.[1] ?? '';
    const corrected = leadingSpace + rawCorrected.trim() + trailingSpace;
    const nodes = para.nodes;
    if (nodes.length === 0) continue;
    if (nodes.length === 1) { nodeReplacements.set(nodes[0].nodeIndex, corrected); continue; }
    const origTotal = para.paraText.length;
    if (origTotal === 0) { nodeReplacements.set(nodes[nodes.length - 1].nodeIndex, corrected); continue; }
    let cursor = 0;
    const corrLen = corrected.length;
    for (let k = 0; k < nodes.length; k++) {
      const isLast = k === nodes.length - 1;
      if (isLast) {
        nodeReplacements.set(nodes[k].nodeIndex, corrected.slice(cursor));
      } else {
        const proportion = nodes[k].text.length / origTotal;
        let target = cursor + Math.round(proportion * corrLen);
        target = Math.max(cursor, Math.min(target, corrLen));
        const win = 10;
        let snap = target;
        for (let d = 1; d <= win; d++) {
          if (target + d <= corrLen && /\s/.test(corrected[target + d - 1] ?? "")) { snap = target + d; break; }
          if (target - d > cursor && /\s/.test(corrected[target - d - 1] ?? "")) { snap = target - d; break; }
        }
        nodeReplacements.set(nodes[k].nodeIndex, corrected.slice(cursor, snap));
        cursor = snap;
      }
    }
  }

  const MARKER = "__GM_";
  let workXml = docXml;
  for (const node of allNodes) workXml = workXml.replace(node.full, `${MARKER}${node.nodeIndex}__`);
  for (const node of allNodes) {
    const marker = `${MARKER}${node.nodeIndex}__`;
    const newText = nodeReplacements.has(node.nodeIndex) ? nodeReplacements.get(node.nodeIndex)! : node.text;
    const newOpen = node.open.includes('xml:space') ? node.open : node.open.replace('<w:t', '<w:t xml:space="preserve"');
    workXml = workXml.replace(marker, `${newOpen}${escapeXml(newText)}${node.close}`);
  }
  return { updatedXml: workXml, corrections };
}

function extractPreviewText(xml: string): string {
  const paraRegex = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g;
  const lines: string[] = [];
  let pm: RegExpExecArray | null;
  while ((pm = paraRegex.exec(xml)) !== null) {
    let line = "";
    const runRegex = /(<w:t(?:[^>]*)>)([^<]*?)(<\/w:t>)/g;
    let rm: RegExpExecArray | null;
    while ((rm = runRegex.exec(pm[0])) !== null) line += unescapeXml(rm[2]);
    if (line.trim()) lines.push(line);
  }
  return lines.join("\n");
}

async function translateText(inputText: string, tone: ToneKey, apiKey: string): Promise<{ finalText: string; corrections: unknown[] }> {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'gpt-6-luna',
      response_format: { type: "json_object" },
      messages: [
        { role: 'system', content: buildPlainTextPrompt(tone) },
        { role: 'user', content: `Process 100% of this text:\n\nINPUT:\n---\n${inputText}\n---` },
      ],
    }),
  });
  if (!res.ok) throw new Error(`OpenAI error: ${res.status} Р Р†Р вЂљРІР‚Сњ ${await res.text()}`);
  const aiData = await res.json();
  const raw = aiData.choices?.[0]?.message?.content ?? "";
  const cleaned = raw.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
  const parsed = JSON.parse(cleaned);
  if (typeof parsed.finalText !== "string") throw new Error('Missing finalText');
  return { finalText: parsed.finalText, corrections: parsed.corrections ?? [] };
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY');
    if (!OPENAI_API_KEY) throw new Error('OPENAI_API_KEY not set');

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SERVICE_ROLE_KEY')!
    );

    const authHeader = req.headers.get('Authorization');
    const ipAddress = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
                      req.headers.get('x-real-ip') || 'unknown';

    const body = await req.json();
    const { text, tone, fileBase64, fileName, isFile, fingerprint } = body;

    let usageType: 'text' | 'word' | 'pdf';
    if (isFile && fileName?.toLowerCase().endsWith('.docx')) {
      usageType = 'word';
    } else if (isFile && fileName?.toLowerCase().endsWith('.pdf')) {
      usageType = 'pdf';
    } else {
      usageType = 'text';
    }

    // ANONIM KULLANICI
    if (!authHeader || authHeader === 'Bearer null' || authHeader === 'Bearer undefined') {
      if (usageType === 'pdf') {
        return new Response(
          JSON.stringify({ error: 'PDF processing requires an account.', limitReason: 'pdf_pro_only' }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 429 }
        );
      }
      if (!fingerprint) {
        return new Response(
          JSON.stringify({ error: 'Fingerprint required for anonymous usage.' }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
        );
      }
      const { data: anonLimit, error: anonError } = await supabaseAdmin
        .rpc('check_anonymous_usage', {
          p_fingerprint: fingerprint,
          p_ip: ipAddress,
          p_type: usageType,
        });
      if (anonError) throw new Error('Anon limit check failed: ' + anonError.message);
      if (!anonLimit.allowed) {
        return new Response(
          JSON.stringify({
            error: 'Daily limit reached. Create a free account to continue.',
            limitReason: anonLimit.reason,
            resetAt: anonLimit.reset_at,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 429 }
        );
      }
      const toneKeyAnon = (String(tone || "standard").toLowerCase().trim()) as ToneKey;
      const validTonesAnon: ToneKey[] = ["standard", "formal", "friendly", "academic"];
      const resolvedToneAnon: ToneKey = validTonesAnon.includes(toneKeyAnon) ? toneKeyAnon : "standard";

      if (fileBase64 && fileName?.toLowerCase().endsWith('.docx')) {
        const zip = new JSZip();
        const binaryData = Uint8Array.from(atob(fileBase64), c => c.charCodeAt(0));
        const content = await zip.loadAsync(binaryData);
        const docXmlFile = content.file("word/document.xml");
        if (!docXmlFile) throw new Error('word/document.xml not found');
        const docXml = await docXmlFile.async("string");
        const { updatedXml, corrections } = await translateDocx(docXml, resolvedToneAnon, OPENAI_API_KEY);
        zip.file("word/document.xml", updatedXml);
        const newZipBase64 = await zip.generateAsync({ type: "base64" });
        const previewText = extractPreviewText(updatedXml);
        return new Response(JSON.stringify({
          result: previewText, fileResult: newZipBase64,
          fileName: `Corrected_${fileName}`, corrections,
          anonRemaining: { text: Math.max(0, 5 - (anonLimit.text_count ?? 0)), word: Math.max(0, 1 - (anonLimit.word_count ?? 0)) }
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const inputTextAnon = text || "";
      if (!inputTextAnon.trim()) throw new Error('No text provided');
      const { finalText, corrections } = await translateText(inputTextAnon, resolvedToneAnon, OPENAI_API_KEY);
      return new Response(
        JSON.stringify({
          result: finalText, corrections,
          anonRemaining: { text: Math.max(0, 5 - (anonLimit.text_count ?? 0)), word: Math.max(0, 1 - (anonLimit.word_count ?? 0)) }
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // GIRIS YAPMIS KULLANICI
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !user) throw new Error('Unauthorized');

    // app_metadata can only be written with the service key; user_metadata is
    // editable by the user, so it must never decide what they are entitled to.
    const isPro = user.app_metadata?.plan === 'pro' || user.app_metadata?.plan === 'yearly';

    const { data: limitData, error: limitError } = await supabaseAdmin
      .rpc('check_and_increment_usage', {
        p_user_id: user.id,
        p_type: usageType,
        p_is_pro: isPro,
      });

    if (limitError) throw new Error('Limit check failed: ' + limitError.message);

    if (!limitData.allowed) {
      const messages: Record<string, string> = {
        daily_text_limit:    'Daily text limit reached. Resets tomorrow.',
        daily_word_limit:    'Daily Word file limit reached. Resets tomorrow.',
        text_limit_buy_more: 'Monthly text limit reached. Purchase extra credits to continue.',
        word_limit_buy_more: 'Monthly Word limit reached. Purchase extra credits to continue.',
        pdf_pro_only:        'PDF processing is a Pro feature.',
        pdf_limit_buy_more:  'Monthly PDF limit reached. Purchase extra credits to continue.',
      };
      return new Response(
        JSON.stringify({ error: messages[limitData.reason] ?? 'Limit reached.', limitReason: limitData.reason }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 429 }
      );
    }

    const toneKey = (String(tone || "standard").toLowerCase().trim()) as ToneKey;
    const validTones: ToneKey[] = ["standard", "formal", "friendly", "academic"];
    const resolvedTone: ToneKey = validTones.includes(toneKey) ? toneKey : "standard";

    if (fileBase64 && fileName?.toLowerCase().endsWith('.docx')) {
      const zip = new JSZip();
      const binaryData = Uint8Array.from(atob(fileBase64), c => c.charCodeAt(0));
      const content = await zip.loadAsync(binaryData);
      const docXmlFile = content.file("word/document.xml");
      if (!docXmlFile) throw new Error('word/document.xml not found');
      const docXml = await docXmlFile.async("string");
      const { updatedXml, corrections } = await translateDocx(docXml, resolvedTone, OPENAI_API_KEY);
      zip.file("word/document.xml", updatedXml);
      const newZipBase64 = await zip.generateAsync({ type: "base64" });
      const previewText = extractPreviewText(updatedXml);
      return new Response(JSON.stringify({
        result: previewText, fileResult: newZipBase64,
        fileName: `Corrected_${fileName}`, corrections,
      }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const inputText = text || "";
    if (!inputText.trim()) throw new Error('No text provided');
    const { finalText, corrections } = await translateText(inputText, resolvedTone, OPENAI_API_KEY);

    return new Response(
      JSON.stringify({ result: finalText, corrections }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return new Response(
      JSON.stringify({ error: message }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
    );
  }
});
