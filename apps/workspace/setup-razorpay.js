import Razorpay from 'razorpay';
import 'dotenv/config';

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

async function setup() {
  try {
    const starterPlan = await razorpay.plans.create({
      period: "monthly",
      interval: 1,
      item: {
        name: "Starter Plan",
        amount: 99900,
        currency: "INR",
        description: "Starter SaaS Plan"
      }
    });

    const proPlan = await razorpay.plans.create({
      period: "monthly",
      interval: 1,
      item: {
        name: "Pro Plan",
        amount: 199900,
        currency: "INR",
        description: "Pro SaaS Plan"
      }
    });

    console.log("RAZORPAY_PLAN_STARTER=" + starterPlan.id);
    console.log("RAZORPAY_PLAN_PRO=" + proPlan.id);
  } catch (err) {
    console.error("Error creating plans:", err);
  }
}

setup();
