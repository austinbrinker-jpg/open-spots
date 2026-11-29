/**
 * Academic Athletes / OSF — front-end configuration.
 * (c) 2026 Austin Brinker. Built for Academic Athletes under exclusive license.
 *
 * Every value in this file is SAFE to publish. It contains no secrets.
 *  - The Supabase anon key is public by design; row level security decides access.
 *  - The Stripe publishable key is public by design; it can only start a checkout.
 *
 * NEVER put these in this file or any file that reaches the browser or GitHub:
 *  - Supabase service role key
 *  - Stripe secret key (sk_...) or webhook signing secret
 * Those live only in server environment variables.
 *
 * Replace the placeholders after the accounts exist. Until then the platform
 * runs against the local test stack.
 */

// ---- Supabase (public) ----
window.OSF_SUPABASE_URL = 'https://blcunfdpyxkmasrziafx.supabase.co';
window.OSF_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJsY3VuZmRweXhrbWFzcnppYWZ4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYwNzI2MjAsImV4cCI6MjEwMTY0ODYyMH0.-dg4ajIjywq7oQ1GXImqP4rbOCDmrNjP3iEXfgEeNu0';

// ---- Stripe (public) ----
window.OSF_STRIPE_PUBLISHABLE_KEY = 'pk_test_51U48ksLAtsFRlexP9TKwFqvDscHlZISH7OXdfH4stXUqq9onl1qZ86BODTn4ESn4y2dtkZ48p5WpdzHain3t6vXZ00AKoDJyhm';
window.OSF_STRIPE_PRICE_ID_MONTHLY = 'price_1U4AEGLAtsFRlexPnGQcmOTy';  // $24/month recurring
window.OSF_STRIPE_PRICE_ID_ANNUAL = 'price_1U4AFELAtsFRlexPIN6sD463';   // $240/year recurring

// ---- Server endpoints ----
// Supabase Edge Functions. The checkout function holds the Stripe secret key.
window.OSF_CHECKOUT_ENDPOINT = window.OSF_SUPABASE_URL + '/functions/v1/create-checkout';
window.OSF_PORTAL_ENDPOINT = window.OSF_SUPABASE_URL + '/functions/v1/billing-portal';

// ---- Product ----
window.OSF_BRAND = 'Academic Athletes';
window.OSF_APP_ORIGIN = 'https://app.academicathletes.com';
window.OSF_PRICE_LABEL = '$24 / month or $240 / year';
