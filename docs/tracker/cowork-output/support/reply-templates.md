# Support reply templates — DRAFT (CW09)

Written 11 October 2026. Plain text, ready to paste. Replace everything in [square brackets]. Never include a password, a code, a token or another customer's details in a reply. Never ask for one.

Sign-off for all: `[Name]`, `Marketing As Art`, `contact@biaaai.com` [CONFIRM support address]

---

## 1. Confirmation email not received

Subject: Your confirmation link

Hi [first name],

I have checked your account: the email address [is / is not] confirmed.

Please look in your spam or promotions folder for a message from an @biaaai.com address. If it is not there, go to https://www.biaaai.com, choose sign in, and use "Send a new link". The link works once, on any device, and you need to press "Confirm my email" on the page that opens.

If it still does not arrive, reply with the time you tried and I will look at the delivery log.

## 2. Link expired or already used

Subject: Your confirmation link

Hi [first name],

That message appears when a link has been used once or is older than its time limit. Press "Send a new link" on the same page and use the newest email only.

## 3. Account under review (waiting screen)

Subject: Your workspace is being prepared

Hi [first name],

Thank you for signing up. Every new account is reviewed before the workspace opens, and you will hear from us by email within 24 hours of finishing onboarding. You finished at [time], so you can expect our email by [time].

There is nothing you need to do. If we need anything from you, the question will appear on your waiting screen and in your inbox.

## 4. We need more information (sent from the admin screen; this is the follow-up if they do not answer)

Subject: One question about your account

Hi [first name],

We asked a question on [date] so we can finish setting up your workspace: "[question]". You can answer on the waiting screen after signing in, or reply to this email.

## 5. Workspace ready, but something is empty

Subject: Your workspace

Hi [first name],

Your workspace is open. Screens that rely on a platform you have not connected are hidden, and figures that need data we do not have yet show "not available" rather than zero.

To fill them, open Ecosystem Connect and connect [platform]. [Screen name] will then show [what].

## 6. Early access ended

Subject: Your early access

Hi [first name],

Your 3-day early access ended on [date]. Everything you created is still in your account. [CONFIRM: decision A9]

To continue, choose Growth or Pro on the Upgrade screen. Both start with a 7-day free trial; a card is required and the first charge is taken when the trial ends unless you cancel before then.

## 7. Early access limit reached

Subject: Early access limits

Hi [first name],

Early access allows one generation of each output type so you can see the product working on your own brand. You have used your [output type]. Other output types are still available, and a paid plan removes this limit.

## 8. Paid but plan not updated

Subject: Your payment of [date]

Hi [first name],

Thank you for letting me know. Your plan updates when our payment provider confirms the payment. I can see [the payment has now been matched and your plan is {plan} / a payment at {time} that was not matched to your account, and I have now linked it. Your plan is {plan}].

Please sign out and in again. If anything still looks wrong, reply to this email.

Internal note: check `/admin` > Unattributed payments, find the account by email, resolve the payment against it (RUNBOOK "A customer paid but has no plan").

## 9. Payment failed

Subject: Your payment did not go through

Hi [first name],

The payment for your [plan] subscription on [date] was declined by the card issuer. [CONFIRM what happens next and by when access is affected.] To update your card, [CONFIRM route].

## 10. Cancellation request

Subject: Your cancellation

Hi [first name],

[CONFIRM route: "I have cancelled your subscription as requested" or "You can cancel here: {link}".] Your access continues until [period end date] and you will not be charged again. Your account and data stay in place unless you ask us to delete them.

If you are willing to share it, I would be grateful to know what did not work for you.

## 11. Refund request

Subject: Your refund request

Hi [first name],

Thank you for your message about the charge of [amount] on [date].

[Approved: I have refunded it in full through our payment provider. It returns to the original payment method; the time it takes to appear depends on your bank.]

[Declined: Under our Refund and Cancellation Policy ({link}) this charge is not refundable because {reason}. Your subscription {remains active until {date} / has been cancelled and will not renew}.]

[CONFIRM: use only after the refund policy is approved and published.]

## 12. A platform will not connect

Subject: Connecting [platform]

Hi [first name],

Sorry for the trouble. To help me find the cause, please send:
1. the exact message you saw, as text or a screenshot (hide any passwords);
2. the time you tried;
3. whether you approved every permission on [platform]'s consent screen.

Two things to try meanwhile: use the account that manages the [Page / ad account / store] you want to connect, and allow pop-ups for biaaai.com.

Internal note: a "redirect" or "redirect_uri" error is on our side (registered callback), not the customer's. Write a defect file.

## 13. Post did not publish

Subject: Your scheduled post

Hi [first name],

I have looked at the post scheduled for [time]. It [was published to {platforms} / was not published to {platform} because: {reason shown}].

[Instagram and Pinterest need an image. Facebook needs a Page selected. Publishing to TikTok and YouTube is not available yet.]

Internal note: check `scheduled_posts.status` and `error` for the post (RUNBOOK).

## 14. Lost authenticator (2FA)

Subject: Access to your account

Hi [first name],

I can help you regain access. Because this removes a security protection, I need to confirm it is you. Please reply from the email address on your account with:
1. the month you created your account;
2. your brand name and website as you entered them.

I will never ask for your password or any code. Once confirmed I will reset two-factor authentication and you will get an email saying so. Please set it up again as soon as you sign in.

Internal note: follow the identity check in RUNBOOK before any reset (text in `cowork-output/runbook-inputs.md`). The admin reset action is task T21. [CONFIRM how to handle a request before T21 exists]

## 15. Data export or deletion

Subject: Your data request

Hi [first name],

[Export: You can download your data from Settings. If you prefer, I can send the export to this address. {CONFIRM the Settings export works}]

[Deletion: I have received your request to delete your account, sent from your account address. Deletion removes your account, your content and your connections, and cannot be undone. Please reply "confirm" and it will be completed within 30 days. If you have an active subscription it will be cancelled at the same time.]

## 16. Wrong or poor AI output

Subject: The [output type] you generated

Hi [first name],

Thank you for flagging this. AI output can be inaccurate and should always be reviewed before use; I am sorry this one missed.

It would help to have the output's date and what was wrong. Results usually improve when [the brand profile is complete / the relevant platform is connected so real data is used / the prompt names the audience and goal]. I have passed the example to our team.

## 17. Feature marked Roadmap

Subject: [Feature]

Hi [first name],

[Feature] is marked Roadmap in the product, which means it is planned and not built yet. I cannot give a date. I have recorded your interest.

## 18. Enterprise, SSO or fine-tuning enquiry

Subject: Enterprise

Hi [first name],

Thank you for your interest. Enterprise is quoted individually, from $5,000 per month. Single sign-on and model fine-tuning are scoped per contract, so the first step is a short call about your requirements. Could you share your company, team size and the two or three things you most need?

## 19. Security report

Subject: Your security report

Hi [first name],

Thank you for reporting this. I have passed it to the person responsible and you will hear back within [time]. Please do not share the details publicly while we investigate, and do not access data that is not yours.

Internal note: record the time, reporter and details; treat as an incident; do not paste any secret into the reply.
