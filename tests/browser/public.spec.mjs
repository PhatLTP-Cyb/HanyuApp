import { expect, test } from '@playwright/test';

test('guest finds the HSK preview and opens the existing writing exercise',async ({page})=>{
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'Dạy và học tiếng Trung.'})).toBeVisible();
  await expect(page.getByText('你好',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Sau'}).click();
  await expect(page.getByText('谢谢',{exact:true})).toBeVisible();
  await page.getByRole('link',{name:/Luyện viết chữ Hán/}).click();
  await expect(page.locator('#tab-write')).toBeVisible();
  await expect(page.locator('#tab-vocab')).toBeHidden();
});

test('protected pages send guests to sign-in and preserve class invite',async ({page})=>{
  await page.goto('/student/classes?join=123456789ABC');
  await expect(page).toHaveURL(/\/login\?next=/);
  await expect(page.getByRole('heading',{name:'Đăng nhập'})).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('chưa kết nối Supabase');
  await page.getByRole('link',{name:'Tạo tài khoản'}).click();
  await expect(page).toHaveURL(/\/register\?next=/);
});
