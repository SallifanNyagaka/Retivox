import type { Metadata } from 'next'
import Link from 'next/link'
import PublicSiteShell from '../components/public/PublicSiteShell'
import styles from '../components/public/public-site.module.css'
import { formatPublicPrice, getGooglePlayUrl, getPublicSiteData } from '../lib/public-site'

export const revalidate = 300
export const metadata: Metadata = {
  title: 'Retivox | Run your business smarter',
  description: 'Track sales, manage stock, control expenses and understand business performance with Retivox, online or offline.',
  openGraph: { title: 'Retivox | Run your business smarter', description: 'Sales, stock and business operations in one workspace, with offline support.', type: 'website' },
}

const features = [
  ['POS', 'Point of sale', 'Record sales, accept supported payment methods and provide clear receipts.'],
  ['ST', 'Stock control', 'Manage products, deliveries, transfers and stock movements across branches.'],
  ['SA', 'Sales tracking', 'Review transaction history, payment status and sales activity by role.'],
  ['PF', 'Finances', 'Track expenses, credit balances and profit using the records available to your business.'],
  ['OF', 'Offline work', 'Keep eligible day-to-day operations available when connectivity drops and sync saved work when service returns.'],
  ['BC', 'Barcode scanning', 'Search for products with compatible camera or connected barcode scanners.'],
  ['CU', 'Customers', 'Maintain customer details and follow up on business credit balances.'],
  ['BR', 'Teams and branches', 'Manage staff access and branch operations according to assigned permissions.'],
  ['AN', 'Business overview', 'See key activity and operational summaries available for your account.'],
]

export default async function MarketingHomePage() {
  const { plans } = await getPublicSiteData()
  const purchasablePlans = plans.filter((plan) => plan.plan_key !== 'trial')
  const googlePlayUrl = getGooglePlayUrl()
  return <PublicSiteShell>
    <section className={styles.hero}>
      <div className={`${styles.container} ${styles.heroGrid}`}>
        <div>
          <p className={styles.eyebrow}>Business operations, together</p>
          <h1>Run your business smarter.</h1>
          <p className={styles.heroCopy}>Track sales, manage stock, control expenses and understand your business performance — with offline support for everyday work.</p>
          <div className={styles.heroActions}>
            <Link className={styles.buttonPrimary} href="/register">Start free trial</Link>
            <Link className={styles.buttonSecondary} href="/downloads">Explore Retivox</Link>
            <a className={styles.buttonSecondary} href={googlePlayUrl} target="_blank" rel="noreferrer">Get it on Google Play</a>
          </div>
          <p className={styles.note}>Use the web app, or check current desktop and Android availability.</p>
        </div>
        <div className={styles.preview} aria-label="Representative Retivox business dashboard preview">
          <div className={styles.previewTop}><span className={styles.previewTitle}><i className={styles.previewDot} /> Retivox workspace</span><span>Sample interface</span></div>
          <div className={styles.previewBody}>
            <div className={styles.previewSide}><span>Overview</span><span>Point of sale</span><span>Stock</span><span>Products</span><span>Finances</span><span>Reports</span></div>
            <div className={styles.previewContent}>
              <div className={styles.previewHeading}><strong>Business overview</strong><span className={styles.previewPill}>Online</span></div>
              <div className={styles.previewCards}><div className={styles.previewCard}><small>Sales</small><b>Transactions</b></div><div className={styles.previewCard}><small>Inventory</small><b>Stock levels</b></div><div className={styles.previewCard}><small>Finance</small><b>Daily summary</b></div></div>
              <div className={styles.previewTable}><div className={styles.previewRow}><span>Recent sales</span><span>View transactions</span></div><div className={styles.previewRow}><span>Products and stock</span><span>Manage catalog</span></div><div className={styles.previewRow}><span>Branches and staff</span><span>Manage access</span></div></div>
              <p className={styles.previewFoot}>Representative interface preview · no live business data shown</p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section id="features" className={styles.section}>
      <div className={styles.container}>
        <div className={styles.sectionHead}><p className={styles.eyebrow}>One workspace for daily operations</p><h2>See what is happening across your business.</h2><p>Retivox brings sales, products, inventory and business records into a shared system for owners, administrators and employees.</p></div>
        <div className={styles.featureGrid}>{features.map(([icon, title, text]) => <article className={styles.feature} key={title}><span className={styles.featureIcon} aria-hidden="true">{icon}</span><h3>{title}</h3><p>{text}</p></article>)}</div>
      </div>
    </section>

    <section className={`${styles.section} ${styles.sectionSoft}`}>
      <div className={styles.container}>
        <div className={styles.sectionHead}><p className={styles.eyebrow}>Set up and get started</p><h2>A clear path from setup to your first sale.</h2><p>Keep your catalog and team organized, then use the tools your business needs.</p></div>
        <div className={styles.steps}><article className={styles.step}><h3>Create an account</h3><p>Register online and set up an owner profile.</p></article><article className={styles.step}><h3>Configure your business</h3><p>Add business details and create the branches you use.</p></article><article className={styles.step}><h3>Add products and stock</h3><p>Build your catalog and record stock received.</p></article><article className={styles.step}><h3>Set up your team</h3><p>Assign authorized staff to their business roles.</p></article><article className={styles.step}><h3>Record and review</h3><p>Make sales and follow business activity in one place.</p></article></div>
      </div>
    </section>

    <section className={styles.section}>
      <div className={styles.container}><div className={styles.sectionHead}><p className={styles.eyebrow}>Built for practical operations</p><h2>For shops and growing businesses.</h2><p>Use the same core tools across different product-based businesses.</p></div><div className={styles.businessList}>{['Retail shops','Mini supermarkets','Wholesalers','Hardware shops','General merchandise','Multi-branch businesses'].map((name) => <span key={name}>{name}</span>)}</div></div>
    </section>

    <section className={`${styles.section} ${styles.sectionSoft}`}>
      <div className={styles.container}><div className={styles.sectionHead}><p className={styles.eyebrow}>Current plans</p><h2>Choose a plan that fits how you work.</h2><p>Prices and available billing periods are read from Retivox plan settings.</p></div>
        {purchasablePlans.length ? <div className={styles.priceGrid}>{purchasablePlans.map((plan) => <article className={styles.priceCard} key={plan.plan_key}><h3>{plan.name}</h3><p>{plan.description}</p>{plan.monthly_enabled ? <><div className={styles.priceLine}>{formatPublicPrice(plan.monthly_amount, plan.currency)}</div><span className={styles.priceLabel}>per month</span></> : null}{plan.yearly_enabled ? <><div className={styles.priceLine}>{formatPublicPrice(plan.yearly_amount, plan.currency)}</div><span className={styles.priceLabel}>per year</span></> : null}{plan.lifetime_enabled && plan.lifetime_amount != null ? <><div className={styles.priceLine}>{formatPublicPrice(plan.lifetime_amount, plan.currency)}</div><span className={styles.priceLabel}>lifetime access</span></> : null}<p>{plan.branch_limit ? `Up to ${plan.branch_limit} branches` : 'Branch limit as configured'}{plan.trial_days > 0 ? ` · ${plan.trial_days}-day trial when eligible` : ''}</p><Link className={styles.buttonPrimary} href="/register">Get started</Link></article>)}</div> : <p className={styles.priceMessage}>Plan pricing is temporarily unavailable. Please check again shortly.</p>}
      </div>
    </section>

    <section className={styles.section}><div className={`${styles.container} ${styles.cta}`}><div><h2>Start with your business in mind.</h2><p>Open the web app, create an account, or see which desktop and Android downloads are currently available.</p></div><div className={styles.heroActions}><Link className={styles.buttonPrimary} href="/register">Create an account</Link><Link className={styles.buttonSecondary} href="/downloads">View downloads</Link></div></div></section>
  </PublicSiteShell>
}
