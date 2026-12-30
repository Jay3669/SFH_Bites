import { expect, test } from '@playwright/test'

const menuCategories = [
  {
    id: 1,
    name: 'Biryani',
    items: [
      {
        id: 101,
        name: 'Chicken Biryani',
        description: 'Aromatic basmati rice with chicken.',
        price: 220,
        categoryId: 1,
        foodType: 'NON_VEG',
        available: true,
      },
      {
        id: 102,
        name: 'Unavailable Biryani',
        price: 190,
        categoryId: 1,
        foodType: 'VEG',
        available: false,
      },
    ],
  },
]

test.beforeEach(async ({ page }) => {
  await page.route('**/api/customer/config', (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({
      success: true,
      data: {
        brandName: 'Surya Food Hub',
        orderingEnabled: true,
        deliveryEnabled: true,
        pickupEnabled: true,
        paymentMethods: { payAtRestaurant: true, cashOnDelivery: true, upi: false },
        upi: null,
        fees: { taxRate: 0, discountPercent: 0, deliveryCharge: 40, minimumOrder: 0 },
      },
    }),
  }))
  await page.route('**/api/customer/menu', (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ success: true, data: { categories: menuCategories } }),
  }))
  await page.route('**/api/customer/home-banners', (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ success: true, data: { defaultBannerEnabled: true, banners: [] } }),
  }))

  await page.goto('/')
  await expect(page.getByText('Our menu')).toBeVisible()
  await expect(page.getByText('Chicken Biryani', { exact: true })).toBeVisible()
})

test('hides unavailable items from the customer menu and filters searchable items', async ({ page }) => {
  await expect(page.getByText('Unavailable Biryani', { exact: true })).toHaveCount(0)

  await page.getByRole('textbox', { name: 'Search menu' }).fill('aromatic')
  await expect(page.getByText('Chicken Biryani', { exact: true })).toBeVisible()
  await expect(page.getByText('Nothing on the plate just yet')).toHaveCount(0)
})

test('adds an available menu item to the customer bag', async ({ page }) => {
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('button', { name: 'Cart, 1 items' }).click()

  await expect(page.getByText('Your bag', { exact: true })).toBeVisible()
  await expect(page.getByText('Chicken Biryani', { exact: true })).toBeVisible()
})
