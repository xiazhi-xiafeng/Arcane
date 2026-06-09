import 'dotenv/config';
import { vaultService } from './src/services/vault.service.js';
import { authService } from './src/services/auth.service.js';

async function main() {
  const pw = 'DirectTest456';
  
  console.log('=== REGISTER ===');
  const { userId } = await authService.register({ masterPassword: pw });
  console.log('userId:', userId);

  console.log('\n=== CREATE ===');
  const created = await vaultService.create(userId, pw, {
    title: 'MyDirectTest',
    username: 'user@test.com',
    password: 'Secret123',
    url: 'https://example.com',
    notes: 'test notes',
    tags: ['tag-a', 'tag-b'],
  });
  console.log('Created:', created.id);

  console.log('\n=== LIST ===');
  const list = await vaultService.list(userId, { limit: 10 });
  console.log('Items:', list.items.length);
  console.log('Tags:', list.items[0].tags);

  console.log('\n=== GET DECRYPTED ===');
  const item = await vaultService.getDecrypted(created.id, userId, pw);
  console.log('title:', item.title);
  console.log('password:', item.password);
  console.log('tags:', item.tags);

  console.log('\n=== ALL PASSED ===');
}

main().catch(err => {
  console.error('FAILED:', err.message);
  console.error('Stack:', err.stack?.split('\n').slice(0, 5).join('\n'));
  process.exit(1);
});