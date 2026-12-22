import dotenv from 'dotenv'

dotenv.config({ path: '.env' })

if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
} else if (process.env.DATABASE_URL) {
  process.env.DATABASE_URL = process.env.DATABASE_URL.replace(
    /\/vertexia_beverage_pos(\?|$)/,
    '/vertexia_beverage_pos_test$1'
  )
}
