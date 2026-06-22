require('dotenv').config();
const { DatabaseSync } = require('node:sqlite');
const path = require('path');

const DB_FILE = process.env.DB_FILE || 'database.db';
console.log(`Connecting to SQLite database at: ${path.resolve(DB_FILE)}`);
const db = new DatabaseSync(DB_FILE);

async function translateTipViaOpenAI(title, content) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY is not configured in .env file.');
  }

  const model = process.env.OPENAI_MODEL || 'gpt-5.4-mini';
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: model,
      response_format: { type: "json_object" },
      messages: [
        {
          role: 'system',
          content: 'You are a translation assistant. Translate the following Vietnamese blog tip (title and content) to English. Return a JSON object with two fields: "title" and "content". Keep English technical terms (such as tool names, programming code, JWT, RAG, etc.) exactly as they are in the original text (do not translate them). Keep the format, newlines, bullet points, numbers, and emojis (e.g. ✅, ❌) exactly the same as the original text.'
        },
        {
          role: 'user',
          content: JSON.stringify({ title, content })
        }
      ],
      temperature: 0.3
    })
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`OpenAI API returned status ${response.status}: ${errorBody}`);
  }

  const data = await response.json();
  if (!data.choices || data.choices.length === 0) {
    throw new Error('OpenAI API returned empty choices.');
  }

  const parsed = JSON.parse(data.choices[0].message.content);
  if (!parsed.title || !parsed.content) {
    throw new Error('OpenAI API response JSON does not contain title or content.');
  }

  return {
    title_en: parsed.title.trim(),
    content_en: parsed.content.trim()
  };
}

async function run() {
  console.log('====================================================');
  console.log('🚀 Starting translation of legacy tips...');
  console.log('====================================================');
  
  try {
    // Select all tips that are not translated (translation_status is null, empty, 'pending', or 'failed')
    const tips = db.prepare("SELECT * FROM tips WHERE translation_status IS NULL OR translation_status != 'done'").all();
    console.log(`Found ${tips.length} tips to process.`);

    let successCount = 0;
    let failCount = 0;

    for (const tip of tips) {
      console.log(`\n[${successCount + failCount + 1}/${tips.length}] Translating Tip ID ${tip.id}: "${tip.title}"`);
      try {
        const translation = await translateTipViaOpenAI(tip.title, tip.content);
        
        const stmt = db.prepare('UPDATE tips SET title_en = ?, content_en = ?, translation_status = ?, updated_at = ? WHERE id = ?');
        const now = new Date().toISOString();
        stmt.run(translation.title_en, translation.content_en, 'done', now, tip.id);
        
        console.log(`✨ Successfully translated & updated Tip ID ${tip.id}`);
        successCount++;
      } catch (err) {
        console.error(`❌ Failed to translate Tip ID ${tip.id}:`, err.message);
        
        // Mark as failed in DB
        try {
          db.prepare("UPDATE tips SET translation_status = 'failed' WHERE id = ?").run(tip.id);
        } catch (dbErr) {
          console.error('Failed to set status to failed in DB:', dbErr.message);
        }
        failCount++;
      }
    }

    console.log('\n====================================================');
    console.log(`🎉 Translation legacy task completed!`);
    console.log(`   Success: ${successCount}`);
    console.log(`   Failed:  ${failCount}`);
    console.log('====================================================');
  } catch (err) {
    console.error('Fatal error in script execution:', err);
  }
}

run();
