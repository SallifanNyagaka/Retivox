import type { Metadata } from 'next'
import Link from 'next/link'
import PublicSiteShell from '../../components/public/PublicSiteShell'
import styles from '../../components/public/public-site.module.css'
import { formatPublicPrice, getPublicSiteData } from '../../lib/public-site'

export const revalidate = 300
export const metadata: Metadata = { title: 'Pricing', description: 'Current Retivox subscription plans and billing options.' }

export default async function PricingPage() {
  const { plans } = await getPublicSiteData()
  return <PublicSiteShell>
    <section className={styles.pageHero}><div className={styles.container}><p className={styles.eyebrow}>Retivox plans</p><h1>Pricing that is kept current.</h1><p>Plan names, prices and available billing periods are loaded from the same subscription settings used by Retivox.</p></div></section>
    <section className={styles.section}><div className={styles.container}>
      {plans.filter((plan) => plan.plan_key !== 'trial').length ? <div className={styles.priceGrid}>{plans.filter((plan) => plan.plan_key !== 'trial').map((plan) => <article className={styles.priceCard} key={plan.plan_key}><h2>{plan.name}</h2><p>{plan.description}</p>{plan.monthly_enabled ? <><div className={styles.priceLine}>{formatPublicPrice(plan.monthly_amount, plan.currency)}</div><span className={styles.priceLabel}>per month</span></> : null}{plan.yearly_enabled ? <><div className={styles.priceLine}>{formatPublicPrice(plan.yearly_amount, plan.currency)}</div><span className={styles.priceLabel}>per year</span></> : null}{plan.lifetime_enabled && plan.lifetime_amount != null ? <><div className={styles.priceLine}>{formatPublicPrice(plan.lifetime_amount, plan.currency)}</div><span className={styles.priceLabel}>lifetime option</span></> : null}<p>{plan.branch_limit ? `${plan.branch_limit} branch limit` : 'Branch availability as configured'}{plan.trial_days > 0 ? ` · Trial eligibility and length are confirmed during signup.` : ''}</p><Link href="/register" className={styles.buttonPrimary}>Create an account</Link></article>)}</div> : <p className={styles.priceMessage}>Pricing is temporarily unavailable. Please check again soon.</p>}
      <p className={`${styles.priceMessage} mt-6`}>Plan access begins after the selected payment is verified. Available methods and any applicable conditions are shown during checkout.</p>
    </div></section>
  </PublicSiteShell>
}
