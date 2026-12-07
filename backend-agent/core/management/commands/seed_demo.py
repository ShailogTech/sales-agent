"""
Seed the database with the demo dataset used across the frontend:

    python manage.py seed_demo
    python manage.py seed_demo --demo-crm

Creates:
  • demo operator user (owner) + api token
  • the four agent configs (Search / Profile / Copywright / Responder)
  • app settings (company profile · ai key · frequent runs)
  • demo sending mailboxes (fake credentials — Settings preview + E2E gate)
  • with --demo-crm: rich visualization data across all 3 modules:
      - Leads Automation: leads (with findings/audits), deals board, email drafts, multi-day pipeline runs
      - Sales Automation: sequences & enrollments, tasks, WhatsApp messages/templates, Asterisk/FreePBX calls, Twenty CRM & LinkedIn integrations
      - Process Automation: replies, unified conversations, trigger rules & execution logs, notifications
"""

import secrets
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone
from rest_framework.authtoken.models import Token

from core.models import (
    AppSettings, AutomationLog, AutomationRule, CallLog, ChatMessage,
    EmailDraft, Enrollment, IntegrationConnection, Lead, Mailbox,
    OutreachTask, PipelineRun, Potential, Reply, Sequence, SequenceStep,
    User, WhatsAppMessage, WhatsAppTemplate, Workspace, WorkspaceNotification,
)
from core.tenancy import workspace_context
from core.workspaces import provision_workspace

DEMO_SLUG = 'demo'

DEMO_USERNAME = 'operator'
DEMO_PASSWORD = 'operator-demo-2026'

LEADS = [
    (
        'Acme Robotics', 'Industrial automation', 'https://acmerobotics.io', 94,
        'Search · scraped 42 pages', True, 'Maharashtra', 'India',
        'growth@acmerobotics.io', '+919820112233', 'https://www.linkedin.com/company/acme-robotics',
        'IN_DPDP', 'legitimate_interest',
        'Warehouse & assembly-line cobot integrator serving Tier-1 auto suppliers across Pune and Chennai.',
        [
            {'area': 'Mobile', 'severity': 'high', 'issue': 'Hero spec sheet overflows on mobile viewports.',
             'recommendation': 'Responsive product configurator + sticky Book Demo CTA.'},
            {'area': 'Performance', 'severity': 'medium', 'issue': 'Homepage LCP is 4.2s due to uncompressed CAD videos.',
             'recommendation': 'Serve adaptive WebM/MP4 previews via CDN.'},
        ],
    ),
    (
        'Kaveri Cold Chain', 'Cold storage & logistics', 'https://kavericoldchain.in', 91,
        'LinkedIn Lead Sync (Q4 India Logistics)', True, 'Maharashtra', 'India',
        'ops@kavericoldchain.in', '+919876543210', 'https://www.linkedin.com/company/kaveri-cold-chain',
        'IN_DPDP', 'lead_gen_form',
        'Temperature-controlled pharma and dairy distribution network operating 18 hubs across Western India.',
        [
            {'area': 'Conversion', 'severity': 'high', 'issue': 'No instant pallet-quote calculator or WhatsApp CTA.',
             'recommendation': 'Add 30-second route quote estimator connected to CRM.'},
            {'area': 'SEO', 'severity': 'medium', 'issue': 'City hub pages share duplicate meta titles.',
             'recommendation': 'Generate city-specific schema & landing pages.'},
        ],
    ),
    (
        'BlueRiver Finance', 'Fintech lending', 'https://blueriver.finance', 89,
        'Search · industry index', True, 'Karnataka', 'India',
        'contact@blueriver.finance', '+919845011223', 'https://www.linkedin.com/company/blueriver-finance',
        'IN_DPDP', 'legitimate_interest',
        'Working-capital and invoice-discounting platform for MSME exporters in Bengaluru.',
        [
            {'area': 'SEO', 'severity': 'high', 'issue': 'Missing structured FAQ & eligibility schema.',
             'recommendation': 'Add on-page SEO titles + interactive eligibility widget.'},
        ],
    ),
    (
        'Deccan Solar Tech', 'Commercial solar EPC', 'https://deccansolar.in', 87,
        'LinkedIn Lead Sync (CleanTech Form)', True, 'Telangana', 'India',
        'projects@deccansolar.in', '+919849022334', 'https://www.linkedin.com/company/deccan-solar',
        'IN_DPDP', 'lead_gen_form',
        'Rooftop and open-access solar EPC contractor for textile and cement plants.',
        [
            {'area': 'Lead Capture', 'severity': 'high', 'issue': 'ROI calculator requires 11 fields before showing output.',
             'recommendation': 'Streamline to 3-step roof-area estimator with instant PDF.'},
        ],
    ),
    (
        'Northwind Logistics', 'Supply chain & freight', 'https://northwindlogistics.com', 84,
        'Search · scraped 34 pages', True, 'Texas', 'United States',
        'dispatch@northwindlogistics.com', '+15125550192', 'https://www.linkedin.com/company/northwind-logistics',
        'US_CA', 'legitimate_interest',
        'Cross-border LTL and drayage carrier with live container tracking.',
        [
            {'area': 'Portal UX', 'severity': 'medium', 'issue': 'Shipment tracking requires legacy portal login.',
             'recommendation': 'Embed public BOL/container lookup widget.'},
        ],
    ),
    (
        'Orbit Health', 'HealthTech SaaS', 'https://orbithealth.ai', 82,
        'Search · partner directory', True, 'Karnataka', 'India',
        'cto@orbithealth.ai', '+919900112244', 'https://www.linkedin.com/company/orbit-health',
        'IN_DPDP', 'consent',
        'Outpatient clinic management & diagnostic workflow software across 140+ clinics.',
        [
            {'area': 'Trust', 'severity': 'medium', 'issue': 'ABDM / security compliance badges buried in footer.',
             'recommendation': 'Surface security posture & clinic case studies above fold.'},
        ],
    ),
    (
        'Chennai Precision Tools', 'CNC & tooling', 'https://chennaiprecision.co.in', 79,
        'Search · Google Maps sweep', True, 'Tamil Nadu', 'India',
        'sales@chennaiprecision.co.in', '+919444055667', 'https://www.linkedin.com/company/chennai-precision',
        'IN_DPDP', 'legitimate_interest',
        'ISO-9001 precision CNC machining & die-casting exporter in Ambattur Industrial Estate.',
        [
            {'area': 'Catalog', 'severity': 'high', 'issue': 'Product specs only available as a 28 MB scanned PDF.',
             'recommendation': 'Searchable web spec table + RFQ drawer.'},
        ],
    ),
    (
        'Helios Energy', 'Renewables / storage', 'https://heliosenergy.com', 76,
        'Search · conference list', True, 'California', 'United States',
        'partners@heliosenergy.com', '+14155550148', 'https://www.linkedin.com/company/helios-energy',
        'US_CA', 'legitimate_interest',
        'Battery energy storage microgrids for commercial campuses.',
        [
            {'area': 'Speed', 'severity': 'medium', 'issue': '3D hero bundle blocks first paint by 3.1s.',
             'recommendation': 'Defer WebGL canvas below initial hero frame.'},
        ],
    ),
    (
        'Vantage Retail Group', 'D2C & omnichannel retail', 'https://vantage-retail.com', 72,
        'Search · scraped 21 pages', True, 'Delhi', 'India',
        'cmo@vantage-retail.com', '+919811223344', 'https://www.linkedin.com/company/vantage-retail',
        'IN_DPDP', 'legitimate_interest',
        'Multi-brand retail operator managing 45 stores and Shopify Plus storefronts.',
        [
            {'area': 'Analytics', 'severity': 'low', 'issue': 'Store locator lacks click-to-call & inventory status.',
             'recommendation': 'Add real-time store stock check + WhatsApp reserve.'},
        ],
    ),
    (
        'Kestrel Manufacturing', 'Precision parts (UK)', 'https://kestrel-mfg.co.uk', 66,
        'Search / Scrape', True, 'England', 'United Kingdom',
        'procurement@kestrel-mfg.co.uk', '+447911123456', 'https://www.linkedin.com/company/kestrel-mfg',
        'UK_PECR', 'legitimate_interest',
        'Aerospace & rail machined components supplier in Birmingham.',
        [
            {'area': 'Mobile', 'severity': 'medium', 'issue': 'Legacy desktop table layout on RFQ form.',
             'recommendation': 'Modernize mobile RFQ intake with CAD upload.'},
        ],
    ),
]

POTENTIALS = [
    ('Kaveri Cold Chain', 'Route-quote portal & CRM integration', '₹6,80,000', 'won', 'Responder agent'),
    ('Acme Robotics', 'Mobile product configurator + 3-region outbound', '₹4,20,000', 'negotiation', 'Copywright agent'),
    ('BlueRiver Finance', 'MSME eligibility portal & SEO overhaul', '₹9,50,000', 'proposal', 'Profile agent'),
    ('Deccan Solar Tech', 'Interactive solar ROI estimator + Twenty CRM sync', '₹3,60,000', 'qualified', 'Copywright agent'),
    ('Northwind Logistics', 'Container lookup portal retainer', '$24,000', 'negotiation', 'Responder agent'),
    ('Orbit Health', 'Clinic onboarding funnel redesign', '₹3,10,000', 'qualified', 'Profile agent'),
    ('Chennai Precision Tools', 'Web spec catalog & RFQ automation', '₹2,40,000', 'discovery', 'Search agent'),
]

REPLIES = [
    ('Kaveri Cold Chain', 'R. Deshmukh · VP Operations', 'email', 'meeting',
     'Loved the pallet-quote audit — booked a 20-min walkthrough for tomorrow 11:30 AM IST.', 'ops@kavericoldchain.in'),
    ('Acme Robotics', 'J. Meyer · Head of Growth', 'email', 'replied',
     'Interested in a pilot for Pune & Chennai — asked for fixed-scope timeline and pricing.', 'growth@acmerobotics.io'),
    ('BlueRiver Finance', 'S. Okafor · Ops Director', 'linkedin', 'meeting',
     'Intro call booked for Thursday 14:00 IST via Calendly.', 'contact@blueriver.finance'),
    ('Deccan Solar Tech', 'A. Reddy · Director', 'email', 'replied',
     'Shared current 11-field calculator link; wants to see the 3-step prototype.', 'projects@deccansolar.in'),
    ('Orbit Health', 'D. Lin · CTO', 'email', 'awaiting',
     'Asked for ABDM & SOC2 architecture notes before next week’s review.', 'cto@orbithealth.ai'),
    ('Vantage Retail Group', 'P. Singh · CMO', 'email', 'awaiting',
     'Requested a D2C store-locator case study before deciding.', 'cmo@vantage-retail.com'),
]


class Command(BaseCommand):
    help = ('Seed the demo user + agent configs (idempotent).  The sample CRM '
            'data (FAKE companies/contacts) is only inserted with --demo-crm — '
            'production/real-use databases must never contain it.')

    def add_arguments(self, parser):
        parser.add_argument(
            '--demo-crm', action='store_true',
            help='Also insert the rich visualization CRM dataset across Leads, Sales & Process modules')
        parser.add_argument(
            '--workspace', type=str, default=DEMO_SLUG,
            help='Workspace slug to seed (defaults to "demo")')

    def handle(self, *args, **options):
        slug = (options.get('workspace') or DEMO_SLUG).strip() or DEMO_SLUG
        ws, _ = Workspace.all_tenants.get_or_create(
            slug=slug, defaults={'name': slug.replace('-', ' ').title()})
        provision_workspace(ws)
        from billing.services import ensure_manual_subscription
        ensure_manual_subscription(ws)  # operator-created: manual Enterprise, never paywalled
        with workspace_context(ws):
            self._seed(ws, options)

    def _seed(self, ws, options):
        now = timezone.now()

        # --- demo user (owner) -------------------------------------------
        if ws.slug == DEMO_SLUG:
            user, created = User.objects.get_or_create(
                username=DEMO_USERNAME,
                defaults={
                    'email': 'operator@agentic.local',
                    'role': User.Roles.OWNER,
                    'first_name': 'Operator',
                    'onboarding': {'done': True},
                },
            )
            if created:
                user.set_password(DEMO_PASSWORD)
                user.save()
            elif options.get('demo_crm') and not (user.onboarding or {}).get('done'):
                user.onboarding = {'done': True}
                user.save(update_fields=['onboarding'])
        else:
            user = User.objects.order_by('id').first()

        token = Token.objects.get_or_create(user=user)[0] if user else None

        # --- settings -----------------------------------------------------
        settings = AppSettings.load()
        if not settings.company_name:
            for field, value in {
                'company_name': 'Shailog Technologies' if ws.slug == DEMO_SLUG else ws.name,
                'company_website': 'https://shailog.com',
                'company_description': 'Custom software engineering team building SaaS platforms, web '
                                       'applications and React Native mobile apps for founders — MVPs '
                                       'shipped in 8–14 weeks with fixed quotes, full IP handover and '
                                       'post-launch support.',
                'services': ['Custom SaaS & web app development', 'React Native mobile apps',
                             'Web design', 'Rapid deployment & support'],
                'ai_provider': 'Google AI',
                'runs_enabled': True,
                'run_frequency': '1h',
            }.items():
                setattr(settings, field, value)
            settings.save(update_fields=[
                'company_name', 'company_website', 'company_description', 'services',
                'ai_provider', 'runs_enabled', 'run_frequency'])

        # --- demo mailboxes -----------------------------------------------
        mb_primary, _ = Mailbox.objects.get_or_create(
            from_email='devesh@shailog.tech',
            defaults={
                'label': 'Shailog primary (demo)',
                'from_name': 'Devesh @ Shailog',
                'smtp_host': 'smtp.shailog.tech',
                'smtp_port': 587,
                'smtp_user': 'devesh@shailog.tech',
                'daily_cap': 35,
                'is_active': True,
                'warmup_enrolled': True,
            },
        )
        Mailbox.objects.get_or_create(
            from_email='sales@shailog.tech',
            defaults={
                'label': 'Shailog outbound #2',
                'from_name': 'Shailog Growth',
                'smtp_host': 'smtp.shailog.tech',
                'smtp_port': 587,
                'smtp_user': 'sales@shailog.tech',
                'daily_cap': 25,
                'is_active': True,
                'warmup_enrolled': True,
            },
        )

        # --- CRM & 3-MODULE VISUALIZATION DATA ----------------------------
        if options.get('demo_crm'):
            if not Lead.objects.exists():
                for (company, industry, website, score, source, profiled,
                     state, country, email, phone, li_url, juris, basis, desc, findings) in LEADS:
                    l = Lead.objects.create(
                        company=company, industry=industry, website=website,
                        has_website=bool(website), score=score, source=source, profiled=profiled,
                        state=state, country=country, contact_email=email, contact_phone=phone,
                        linkedin_url=li_url, jurisdiction=juris, legal_basis=basis,
                        description=desc, findings=findings,
                        retention_expires_at=now + timedelta(days=540),
                    )
                    if company in ('Acme Robotics', 'Kaveri Cold Chain', 'BlueRiver Finance'):
                        Lead.objects.filter(pk=l.pk).update(
                            twenty_company_id=f'tw-comp-{l.pk}',
                            twenty_person_id=f'tw-pers-{l.pk}',
                        )

            lead_by_name = {l.company: l for l in Lead.objects.all()}

            if not Potential.objects.exists():
                for company, opportunity, value, stage, owner in POTENTIALS:
                    Potential.objects.create(
                        company=company, opportunity=opportunity, value=value,
                        stage=stage, owner_agent=owner, lead=lead_by_name.get(company),
                    )

            if not EmailDraft.objects.exists():
                draft_specs = [
                    ('Acme Robotics', 'growth@acmerobotics.io',
                     'Quick mobile configurator idea for Acme Robotics',
                     EmailDraft.Statuses.DRAFT, '', None, None),
                    ('Chennai Precision Tools', 'sales@chennaiprecision.co.in',
                     'Turning your 28 MB spec PDF into an instant RFQ catalog',
                     EmailDraft.Statuses.DRAFT, '', None, None),
                    ('Helios Energy', 'partners@heliosenergy.com',
                     'Cutting 3.1s off heliosenergy.com hero load',
                     EmailDraft.Statuses.DRAFT, '', None, None),
                    ('Deccan Solar Tech', 'projects@deccansolar.in',
                     '3-step solar ROI calculator for Deccan Solar',
                     EmailDraft.Statuses.QUEUED, '', now + timedelta(minutes=25), None),
                    ('Kaveri Cold Chain', 'ops@kavericoldchain.in',
                     '30-second pallet route estimator for Kaveri Cold Chain',
                     EmailDraft.Statuses.SENT, EmailDraft.Via.CONSOLE, None, now - timedelta(days=3)),
                    ('BlueRiver Finance', 'contact@blueriver.finance',
                     'MSME eligibility widget + structured SEO for BlueRiver',
                     EmailDraft.Statuses.SENT, EmailDraft.Via.CONSOLE, None, now - timedelta(days=2)),
                    ('Orbit Health', 'cto@orbithealth.ai',
                     'Surfacing ABDM trust & clinic onboarding on orbithealth.ai',
                     EmailDraft.Statuses.SENT, EmailDraft.Via.CONSOLE, None, now - timedelta(days=1)),
                    ('Northwind Logistics', 'dispatch@northwindlogistics.com',
                     'Public container & BOL tracking widget for Northwind',
                     EmailDraft.Statuses.SENT, EmailDraft.Via.CONSOLE, None, now - timedelta(hours=5)),
                ]
                for company, to_email, subj, st, via, sched, sent_dt in draft_specs:
                    lead = lead_by_name.get(company)
                    d = EmailDraft.objects.create(
                        lead=lead,
                        mailbox=mb_primary,
                        company=company,
                        to_email=to_email,
                        subject=subj,
                        body=(
                            f'Hi {company} team,\n\n'
                            f'While reviewing {lead.website if lead else company}, we spotted two quick '
                            f'conversion & speed wins tailored to your buyers.\n\n'
                            f'Open to a 15-minute walkthrough this week?\n\n'
                            f'Best,\nDevesh · Shailog Technologies'
                        ),
                        findings=lead.findings if lead else [],
                        status=st,
                        sent_via=via,
                        scheduled_for=sched,
                        sent_at=sent_dt,
                    )
                    if sent_dt:
                        EmailDraft.objects.filter(pk=d.pk).update(created_at=sent_dt - timedelta(hours=2), updated_at=sent_dt)

            if not Reply.objects.exists():
                for idx, (company, contact, channel, reply_status, summary, from_em) in enumerate(REPLIES):
                    lead = lead_by_name.get(company)
                    r = Reply.objects.create(
                        lead=lead,
                        mailbox=mb_primary,
                        company=company,
                        contact=contact,
                        from_email=from_em,
                        subject=f'Re: Quick idea for {company}',
                        channel=channel,
                        status=reply_status,
                        summary=summary,
                    )
                    Reply.objects.filter(pk=r.pk).update(created_at=now - timedelta(hours=6 * (idx + 1)))

            if PipelineRun.objects.count() < 4:
                run_history = [
                    (5, 'schedule', 3, 2, 1, 'Sweep: Industrial & Cold Chain (Maharashtra)'),
                    (4, 'schedule', 2, 1, 1, 'Sweep: Fintech & HealthTech (Bengaluru)'),
                    (3, 'manual', 2, 2, 1, 'Sweep: CleanTech & Solar EPC (Hyderabad)'),
                    (2, 'schedule', 1, 1, 1, 'Sweep: CNC & Precision Manufacturing (Chennai)'),
                    (1, 'schedule', 2, 1, 2, 'Sweep: US & UK Supply Chain Follow-up'),
                ]
                for days_ago, trig, lc, pc, rc, note in run_history:
                    pr = PipelineRun.objects.create(
                        triggered_by=trig,
                        leads_created=lc,
                        potentials_created=pc,
                        replies_created=rc,
                        summary={'notes': [note], 'agents': ['Search', 'Profile', 'Copywright', 'Responder']},
                    )
                    ts = now - timedelta(days=days_ago, hours=2)
                    PipelineRun.objects.filter(pk=pr.pk).update(started_at=ts, finished_at=ts + timedelta(seconds=42))

            ChatMessage.objects.get_or_create(
                role='ai',
                text='Responder online. 10 profiled leads, 7 active deals (₹29.6L + $24k pipeline), 3 drafts awaiting approval, and Twenty CRM + Asterisk/FreePBX sync active.',
            )

            # --- Sales Automation: Sequences & Enrollments ----------------
            seq, _ = Sequence.objects.get_or_create(
                name='Omni-Channel High-Fit Buyer Playbook',
                defaults={'is_default': True, 'active': True},
            )
            if not seq.steps.exists():
                SequenceStep.objects.create(
                    sequence=seq, order=1, channel=SequenceStep.Channels.EMAIL, delay_days=3,
                    subject='Re: Quick audit for {{company}}',
                    body='Hi {{company}} team — circling back on the two website quick wins I shared earlier this week.',
                )
                SequenceStep.objects.create(
                    sequence=seq, order=2, channel=SequenceStep.Channels.LINKEDIN_TASK, delay_days=2,
                    body='Hi, shared a 2-point audit for {{company}} via email — happy to connect here on LinkedIn.',
                )
                SequenceStep.objects.create(
                    sequence=seq, order=3, channel=SequenceStep.Channels.WHATSAPP, delay_days=2,
                    body='Hi {{company}} team, sent a short website audit by email — happy to share the 1-page PDF here if easier. Reply STOP anytime.',
                )
                SequenceStep.objects.create(
                    sequence=seq, order=4, channel=SequenceStep.Channels.CALL_TASK, delay_days=3,
                    body='Call decision-maker via Asterisk/FreePBX to offer a 15-min live walkthrough.',
                )

            if not Enrollment.objects.exists():
                enroll_specs = [
                    ('Acme Robotics', 2, Enrollment.Statuses.ACTIVE, now + timedelta(days=1), ''),
                    ('Deccan Solar Tech', 1, Enrollment.Statuses.ACTIVE, now + timedelta(hours=14), ''),
                    ('Chennai Precision Tools', 0, Enrollment.Statuses.ACTIVE, now + timedelta(days=2), ''),
                    ('Kaveri Cold Chain', 3, Enrollment.Statuses.STOPPED, None, 'Meeting booked'),
                    ('Orbit Health', 2, Enrollment.Statuses.PAUSED, None, 'Awaiting security docs'),
                ]
                for company, step_num, st, due, reason in enroll_specs:
                    lead = lead_by_name.get(company)
                    if lead:
                        Enrollment.objects.create(
                            lead=lead, sequence=seq, current_step=step_num,
                            status=st, next_due_at=due, stop_reason=reason,
                        )

            # --- Sales Automation: Outreach Tasks -------------------------
            if not OutreachTask.objects.exists():
                task_specs = [
                    ('Acme Robotics', OutreachTask.Channels.CALL, OutreachTask.Priorities.HIGH, OutreachTask.Statuses.OPEN,
                     'Call J. Meyer · Review Pune/Chennai pilot quote', '+919820112233', ''),
                    ('Deccan Solar Tech', OutreachTask.Channels.LINKEDIN, OutreachTask.Priorities.HIGH, OutreachTask.Statuses.OPEN,
                     'LinkedIn connect · A. Reddy (Deccan Solar)', '', 'https://www.linkedin.com/company/deccan-solar'),
                    ('Orbit Health', OutreachTask.Channels.NOTE, OutreachTask.Priorities.HIGH, OutreachTask.Statuses.OPEN,
                     'Send ABDM & security architecture PDF to CTO', '', ''),
                    ('Chennai Precision Tools', OutreachTask.Channels.LINKEDIN, OutreachTask.Priorities.MEDIUM, OutreachTask.Statuses.OPEN,
                     'LinkedIn outreach · Chennai Precision Tools', '', 'https://www.linkedin.com/company/chennai-precision'),
                    ('Vantage Retail Group', OutreachTask.Channels.WHATSAPP, OutreachTask.Priorities.MEDIUM, OutreachTask.Statuses.OPEN,
                     'Share Shopify Plus omnichannel case study', '+919811223344', ''),
                    ('Kaveri Cold Chain', OutreachTask.Channels.CALL, OutreachTask.Priorities.HIGH, OutreachTask.Statuses.DONE,
                     'Discovery call · Confirmed pallet-quote walkthrough', '+919876543210', ''),
                ]
                for company, ch, prio, st, title, phone, url in task_specs:
                    lead = lead_by_name.get(company)
                    OutreachTask.objects.create(
                        lead=lead, title=title, channel=ch, priority=prio, status=st,
                        phone=phone, url=url,
                        message=f'Follow up with {company} regarding website audit & proposal.',
                        due_at=now + timedelta(hours=5) if st == OutreachTask.Statuses.OPEN else now - timedelta(hours=4),
                        completed_at=now - timedelta(hours=3) if st == OutreachTask.Statuses.DONE else None,
                    )

            # --- Sales Automation: WhatsApp (OpenWA) ----------------------
            if not WhatsAppTemplate.objects.exists():
                WhatsAppTemplate.objects.create(
                    name='Audit PDF Follow-up',
                    category='followup',
                    body='Hi {{company}} team, just emailed a 2-minute website audit—happy to share the summary here if convenient. Reply STOP anytime.',
                )
                WhatsAppTemplate.objects.create(
                    name='Demo Confirmation',
                    category='meeting',
                    body='Hi {{company}}, looking forward to our 20-minute walkthrough! Let us know if you need to reschedule.',
                )

            if not WhatsAppMessage.objects.exists():
                wa_specs = [
                    ('Kaveri Cold Chain', WhatsAppMessage.Directions.OUTBOUND, WhatsAppMessage.Statuses.SENT,
                     '+919876543210', 'Hi Kaveri Cold Chain team, shared a quick pallet-quote portal mockup by email. Let me know if sharing here is easier!'),
                    ('Kaveri Cold Chain', WhatsAppMessage.Directions.INBOUND, WhatsAppMessage.Statuses.RECEIVED,
                     '+919876543210', 'Thanks Devesh! Saw the email — let’s review it on tomorrow’s 11:30 AM call.'),
                    ('Acme Robotics', WhatsAppMessage.Directions.OUTBOUND, WhatsAppMessage.Statuses.DRAFT,
                     '+919820112233', 'Hi Acme Robotics team, prepared the fixed-scope mobile configurator estimate—ready to send whenever convenient. Reply STOP anytime.'),
                    ('Deccan Solar Tech', WhatsAppMessage.Directions.OUTBOUND, WhatsAppMessage.Statuses.DRAFT,
                     '+919849022334', 'Hi Deccan Solar team, built a quick 3-step preview of your rooftop ROI calculator. Reply STOP anytime.'),
                ]
                for company, direction, st, phone, txt in wa_specs:
                    WhatsAppMessage.objects.create(
                        lead=lead_by_name.get(company),
                        direction=direction,
                        company=company,
                        sender_name='R. Deshmukh' if direction == WhatsAppMessage.Directions.INBOUND else 'Devesh @ Shailog',
                        to_phone=phone,
                        text=txt,
                        status=st,
                        sent_at=now - timedelta(hours=3) if st in (WhatsAppMessage.Statuses.SENT, WhatsAppMessage.Statuses.RECEIVED) else None,
                    )

            # --- Sales Automation: Integrations (Twenty CRM, Asterisk/FreePBX, LinkedIn, Activepieces) ---
            if not IntegrationConnection.objects.exists():
                conns = [
                    (IntegrationConnection.Providers.TWENTY_CRM, 'Twenty CRM (Workspace Sync)',
                     'https://api.twenty.com', 'tw_demo_live_9f8a7b6c5d4e', {}, True),
                    (IntegrationConnection.Providers.ASTERISK_FREEPBX, 'Office Asterisk 22 + FreePBX 17',
                     'https://pbx.warmpulse.tech:8089', 'ari_demo_key_2026',
                     {'ariUser': 'warmpulse', 'sipContext': 'from-internal', 'defaultExtension': '101'}, True),
                    (IntegrationConnection.Providers.LINKEDIN, 'LinkedIn Ads Lead Sync API',
                     'https://www.linkedin.com/company/warmpulse', '', {}, True),
                    (IntegrationConnection.Providers.ACTIVEPIECES, 'Activepieces Lead Router',
                     'https://cloud.activepieces.com/api/v1/webhooks/wp-demo-flow', '', {}, True),
                    (IntegrationConnection.Providers.CALENDLY, 'Calendly 20-Min Discovery',
                     'https://calendly.com/warmpulse/20min', '', {}, True),
                ]
                for prov, name, url, key, cfg, en in conns:
                    IntegrationConnection.objects.create(
                        provider=prov, name=name, target_url=url, api_key=key, config=cfg,
                        enabled=en, webhook_token=secrets.token_urlsafe(20),
                        last_synced_at=now - timedelta(minutes=18),
                    )

            # --- Sales Automation: Calls (Asterisk 22 + FreePBX 17) -------
            if not CallLog.objects.exists():
                call_specs = [
                    ('Kaveri Cold Chain', CallLog.Providers.ASTERISK_FREEPBX, '+919876543210', '101',
                     CallLog.Statuses.COMPLETED, 'Connected · Interested', 265, '', True, True,
                     'Confirmed 18 cold-storage hubs need instant route calculator. Walkthrough set for 11:30 AM.',
                     'Agent: Hi Rajesh, calling from Shailog regarding the pallet-quote audit.\nProspect: Yes Devesh, timing is great—let’s walk through it tomorrow at 11:30.',
                     ''),
                    ('Acme Robotics', CallLog.Providers.ASTERISK_FREEPBX, '+919820112233', '101',
                     CallLog.Statuses.COMPLETED, 'Callback Requested', 142, '', True, True,
                     'Asked for fixed-price quote breakdown across Pune & Chennai regions.',
                     'Agent: Following up on the mobile configurator audit.\nProspect: Send over the milestone pricing and call me Friday afternoon.',
                     ''),
                    ('Deccan Solar Tech', CallLog.Providers.EXOTEL, '+919849022334', '102',
                     CallLog.Statuses.COMPLETED, 'Left Voicemail', 48, 'pipecat', True, False,
                     'Left concise voicemail referencing the 3-step solar ROI calculator.',
                     '', ''),
                    ('Kestrel Manufacturing', CallLog.Providers.ASTERISK_FREEPBX, '+447911123456', '101',
                     CallLog.Statuses.BLOCKED, '', 0, 'pipecat', True, False,
                     'Automated AI dial attempt blocked automatically by compliance engine.', '',
                     'Blocked by UK PECR Reg. 19: automated AI voice calls to UK (+44) numbers are prohibited.'),
                ]
                for (company, prov, num, ext, st, disp, dur, ai_eng, notice, consent,
                     notes, trans, err) in call_specs:
                    CallLog.objects.create(
                        lead=lead_by_name.get(company),
                        provider=prov,
                        direction=CallLog.Directions.OUTBOUND,
                        to_number=num,
                        from_number='+912248901100',
                        extension=ext,
                        status=st,
                        disposition=disp,
                        duration_sec=dur,
                        ai_voice_engine=ai_eng,
                        recording_notice_played=notice,
                        recording_consent=consent,
                        notes=notes,
                        transcript=trans,
                        error=err,
                        external_call_id=f'ast-demo-{secrets.token_hex(4)}' if st == CallLog.Statuses.COMPLETED else '',
                        started_at=now - timedelta(hours=2),
                        ended_at=now - timedelta(hours=2) + timedelta(seconds=dur) if dur else None,
                    )

            # --- Process Automation: Triggers & Logs ----------------------
            if not AutomationRule.objects.exists():
                r1 = AutomationRule.objects.create(
                    name='High-fit lead (≥ 80) → Queue LinkedIn task & sync Twenty CRM',
                    description='Auto-creates an assisted LinkedIn task and upserts Company + Person to Twenty CRM.',
                    event=AutomationRule.Events.LEAD_HIGH_SCORE,
                    conditions={'minScore': 80},
                    actions=[{'type': 'create_task', 'channel': 'linkedin', 'priority': 'high'}, {'type': 'push_crm'}],
                    enabled=True, run_count=14, last_triggered_at=now - timedelta(minutes=35),
                )
                r2 = AutomationRule.objects.create(
                    name='Interested reply → Advance deal to Qualified & alert team',
                    description='Moves deal stage forward and creates a high-priority Asterisk/FreePBX call task.',
                    event=AutomationRule.Events.REPLY_RECEIVED,
                    conditions={'replyIntent': 'interested'},
                    actions=[{'type': 'change_deal_stage', 'stage': 'qualified'}, {'type': 'create_task', 'channel': 'call'}],
                    enabled=True, run_count=6, last_triggered_at=now - timedelta(hours=2),
                )
                r3 = AutomationRule.objects.create(
                    name='Call completed → Push Deepgram transcript note to Twenty CRM',
                    description='Attaches post-call disposition & transcript directly onto the Twenty CRM record.',
                    event=AutomationRule.Events.CALL_COMPLETED,
                    conditions={},
                    actions=[{'type': 'push_crm'}, {'type': 'send_webhook'}],
                    enabled=True, run_count=5, last_triggered_at=now - timedelta(hours=1),
                )
                for rule, comp, ev, summ in [
                    (r3, 'Kaveri Cold Chain', 'call.completed', 'Synced 265s call transcript & disposition to Twenty CRM'),
                    (r2, 'Acme Robotics', 'reply.received', 'Moved deal to Negotiation & queued high-priority call task'),
                    (r1, 'Deccan Solar Tech', 'lead.high_score', 'Queued LinkedIn connection task & pushed lead (score 87) to Twenty CRM'),
                    (r1, 'BlueRiver Finance', 'lead.high_score', 'Pushed lead (score 89) to Twenty CRM & notified workspace'),
                ]:
                    AutomationLog.objects.create(
                        rule=rule, rule_name=rule.name, event=ev,
                        lead=lead_by_name.get(comp), company=comp, status='ok', summary=summ,
                    )

            # --- Process Automation: Notifications ------------------------
            if not WorkspaceNotification.objects.exists():
                notifs = [
                    (WorkspaceNotification.Kinds.MEETING, 'Meeting booked: Kaveri Cold Chain',
                     'R. Deshmukh booked a 20-min pallet-quote walkthrough for tomorrow 11:30 AM IST.',
                     'conversations', '', False, 'Kaveri Cold Chain'),
                    (WorkspaceNotification.Kinds.REPLY, 'Interested reply from Acme Robotics',
                     'J. Meyer asked for fixed-scope timeline & milestone pricing across Pune and Chennai.',
                     'replies', '', False, 'Acme Robotics'),
                    (WorkspaceNotification.Kinds.WHATSAPP, 'Inbound WhatsApp: Kaveri Cold Chain',
                     '“Thanks Devesh! Saw the email — let’s review it on tomorrow’s 11:30 AM call.”',
                     'whatsapp', '', False, 'Kaveri Cold Chain'),
                    (WorkspaceNotification.Kinds.TRIGGER, 'Twenty CRM & Asterisk/FreePBX synced',
                     '3 top leads and 2 Deepgram call transcripts pushed to Twenty CRM.',
                     'triggers', '', True, 'BlueRiver Finance'),
                ]
                for kind, title, body, page, sub, is_read, comp in notifs:
                    WorkspaceNotification.objects.create(
                        kind=kind, title=title, body=body, link_page=page, link_sub=sub,
                        is_read=is_read, lead=lead_by_name.get(comp),
                    )

        self.stdout.write(self.style.SUCCESS(f'Seed complete ({ws.slug}).'))
        if user and token:
            self.stdout.write(f'  Demo user : {user.username} / {DEMO_PASSWORD} (role: {user.role})')
            self.stdout.write(f'  API token : {token.key}')
