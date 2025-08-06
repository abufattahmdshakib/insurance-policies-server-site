import express from 'express';
import cors from "cors"
import dotenv from 'dotenv'
import { MongoClient, ServerApiVersion, ObjectId } from 'mongodb'
import admin from "firebase-admin"



// Load environment variables from .env file
dotenv.config();
import stripe from "stripe"

// const stripe = require('stripe')(process.env.PAYMENT_GATEWAY_KEY);

const app = express();
const port = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());


const decodedKey = Buffer.from(process.env.FB_SERVICE_KEY, 'base64').toString('utf8');
const serviceAccount = JSON.parse(decodedKey);

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});
// const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.xttfi9y.mongodb.net/parcelDB?retryWrites=true&w=majority&appName=Cluster0`;
// console.log(uri);

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

await client.connect()
console.log("Mongodb is connect 🫱")
async function run() {
  try {

    const db = client.db('parcelDB'); // database name
    const usersCollection = db.collection('users');
    const parcelsCollection = db.collection('parcels');
    const addadmins = db.collection('addadmin');
    const amounts = db.collection('SendParcel');
    const agentRequestsCollection = db.collection('agentRequests');

    const Application = db.collection('Application');
    const trackingsCollection = db.collection("trackings");
    const paymentsCollection = db.collection('payments');
    const ridersCollection = db.collection('riders');

    // custom middlewares
    const verifyFBToken = async (req, res, next) => {
      const authHeader = req.headers.authorization;
      if (!authHeader) {
        return res.status(401).send({ message: 'unauthorized access' })
      }
      const token = authHeader.split(' ')[1];
      if (!token) {
        return res.status(401).send({ message: 'unauthorized access' })
      }

      // verify the token
      try {
        const decoded = await admin.auth().verifyIdToken(token);
        req.decoded = decoded;
        next();
      }
      catch (error) {
        return res.status(403).send({ message: 'forbidden access' })
      }
    }

    const verifyAdmin = async (req, res, next) => {
      const email = req.decoded.email;
      const query = { email }
      const user = await usersCollection.findOne(query);
      if (!user || user.role !== 'admin') {
        return res.status(403).send({ message: 'forbidden access' })
      }
      next();
    }

    const verifyRider = async (req, res, next) => {
      const email = req.decoded.email;
      const query = { email }
      const user = await usersCollection.findOne(query);
      if (!user || user.role !== 'rider') {
        return res.status(403).send({ message: 'forbidden access' })
      }
      next();
    }

    // my postede st 
    app.post("/Application", async (req, res) => {
      try {
        const { email } = req.body;
        if (!email) {
          return res.status(400).send({ message: "Email is required" });
        }

        //  Removed duplicate email check
        const result = await Application.insertOne(req.body);
        res.send({ insertedId: result.insertedId });
      } catch (error) {
        console.error("Error inserting application:", error);
        res.status(500).send({ message: "Internal server error" });
      }
    });
    // Ei GET route `/Application` user-er email query 
    app.get("/Application", async (req, res) => {
      try {
        const email = req.query.email;
        if (!email) return res.status(400).send({ message: "Email is required" });

        const applications = await Application.find({ email }).toArray();
        res.send(applications);
      } catch (error) {
        console.error("Fetch error:", error);
        res.status(500).send({ message: "Server error" });
      }
    });
    // This DELETE route '/Application/:id' deletes a specific application from the database by its ID.
    app.delete("/Application/:id", async (req, res) => {
      try {
        const id = req.params.id;
        const result = await Application.deleteOne({ _id: new ObjectId(id) });
        res.send(result);
      } catch (error) {
        console.error("Delete error:", error);
        res.status(500).send({ message: "Server error" });
      }
    });

    // amotun st
    app.post("/SendParcel", async (req, res) => {
      try {
        const data = req.body;
        const applicationData = {
          ...data,
          applicationId: `APP-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          submissionDate: new Date().toISOString(),
          creation_date: new Date().toISOString(),
        };
        const result = await amounts.insertOne(applicationData);

        if (result.insertedId) {
          res.send({
            insertedId: result.insertedId,
            message: "Application submitted successfully",
            applicationId: applicationData.applicationId
          });
        } else {
          res.status(500).send({ message: "Failed to submit application" });
        }

      } catch (error) {
        console.error("Error inserting application:", error);
        res.status(500).send({
          message: "Internal server error",
          error: error.message
        });
      }
    });
    // get 
    // GET route to fetch parcels by email
    app.get("/SendParcel", async (req, res) => {
      const email = req.query.email;
      const result = await amounts.find({ email }).toArray();
      res.send(result);
    });
    // delet 
    app.delete("/SendParcel/:id", async (req, res) => {
      const id = req.params.id;
      const result = await amounts.deleteOne({ _id: new ObjectId(id) });
      res.send(result);
    });

    // prement  
    app.get("/SendParcel/:id", async (req, res) => {
      try {
        const id = req.params.id;

        // Validate ObjectId format
        if (!ObjectId.isValid(id)) {
          return res.status(400).send({ message: "Invalid parcel ID format" });
        }

        const parcel = await amounts.findOne({ _id: new ObjectId(id) });

        if (!parcel) {
          return res.status(404).send({ message: "Parcel not found" });
        }

        res.send(parcel);
      } catch (error) {
        console.error("Error fetching parcel:", error);
        res.status(500).send({ message: "Server error", error: error.message });
      }
    });


    // amotun end
    // my postede end

    app.get("/users/search", async (req, res) => {
      const emailQuery = req.query.email;
      if (!emailQuery) {
        return res.status(400).send({ message: "Missing email query" });
      }

      const regex = new RegExp(emailQuery, "i"); // case-insensitive partial match

      try {
        const users = await usersCollection
          .find({ email: { $regex: regex } })
          // .project({ email: 1, createdAt: 1, role: 1 })
          .limit(10)
          .toArray();
        res.send(users);
      } catch (error) {
        console.error("Error searching users", error);
        res.status(500).send({ message: "Error searching users" });
      }
    });

    // GET: Get user role by email
    app.get('/users/:email/role', async (req, res) => {
      try {
        const email = req.params.email;

        if (!email) {
          return res.status(400).send({ message: 'Email is required' });
        }

        const user = await usersCollection.findOne({ email });

        if (!user) {
          return res.status(404).send({ message: 'User not found' });
        }

        res.send({ role: user.role || 'user' });
        console.log(user);
      } catch (error) {
        console.error('Error getting user role:', error);
        res.status(500).send({ message: 'Failed to get role' });
      }
    });


    app.post('/users', async (req, res) => {
      const email = req.body.email;
      const userExists = await usersCollection.findOne({ email })
      if (userExists) {
        // update last login
        return res.status(200).send({ message: 'User already exists', inserted: false });
      }
      const user = req.body;
      const result = await usersCollection.insertOne(user);
      res.send(result);
    })

    app.patch("/users/:id/role", verifyFBToken, verifyAdmin, async (req, res) => {
      const { id } = req.params;
      const { role } = req.body;

      if (!["admin", "user"].includes(role)) {
        return res.status(400).send({ message: "Invalid role" });
      }

      try {
        const result = await usersCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { role } }
        );
        res.send({ message: `User role updated to ${role}`, result });
      } catch (error) {
        console.error("Error updating user role", error);
        res.status(500).send({ message: "Failed to update user role" });
      }
    });


    // parcels api
    // GET: All parcels OR parcels by user (created_by), sorted by latest
    app.get('/parcels', verifyFBToken, async (req, res) => {
      try {
        const { email, payment_status, delivery_status } = req.query;
        let query = {}
        if (email) {
          query = { created_by: email }

        }
        if (payment_status) {
          query.payment_status = payment_status
        }

        if (delivery_status) {
          query.delivery_status = delivery_status
        }

        const options = {
          sort: { createdAt: -1 }, // Newest first
        };

        console.log('parcel query', req.query, query)

        const parcels = await parcelsCollection.find(query, options).toArray();
        res.send(parcels);
      } catch (error) {
        console.error('Error fetching parcels:', error);
        res.status(500).send({ message: 'Failed to get parcels' });
      }
    });

    // GET: Get a specific parcel by ID
    app.get('/parcels/:id', async (req, res) => {

      try {
        const id = req.params.id;

        const parcel = await parcelsCollection.findOne({ _id: new ObjectId(id) });

        if (!parcel) {
          return res.status(404).send({ message: 'Parcel not found' });
        }

        res.send(parcel);
      } catch (error) {
        console.error('Error fetching parcel:', error);
        res.status(500).send({ message: 'Failed to fetch parcel' });
      }

    });

    app.get('/parcels/delivery/status-count', async (req, res) => {
      const pipeline = [
        {
          $group: {
            _id: '$delivery_status',
            count: {
              $sum: 1
            }
          }
        },
        {
          $project: {
            status: '$_id',
            count: 1,
            _id: 0
          }
        }
      ];

      const result = await parcelsCollection.aggregate(pipeline).toArray();
      res.send(result);
    })

    // GET: Get pending delivery tasks for a rider
    app.get('/rider/parcels', verifyFBToken, verifyRider, async (req, res) => {
      try {
        const email = req.query.email;

        if (!email) {
          return res.status(400).send({ message: 'Rider email is required' });
        }

        const query = {
          assigned_rider_email: email,
          delivery_status: { $in: ['rider_assigned', 'in_transit'] },
        };

        const options = {
          sort: { creation_date: -1 }, // Newest first
        };

        const parcels = await parcelsCollection.find(query, options).toArray();
        res.send(parcels);
      } catch (error) {
        console.error('Error fetching rider tasks:', error);
        res.status(500).send({ message: 'Failed to get rider tasks' });
      }
    });

    // GET: Load completed parcel deliveries for a rider
    app.get('/rider/completed-parcels', verifyFBToken, verifyRider, async (req, res) => {
      try {
        const email = req.query.email;

        if (!email) {
          return res.status(400).send({ message: 'Rider email is required' });
        }

        const query = {
          assigned_rider_email: email,
          delivery_status: {
            $in: ['delivered', 'service_center_delivered']
          },
        };

        const options = {
          sort: { creation_date: -1 }, // Latest first
        };

        const completedParcels = await parcelsCollection.find(query, options).toArray();

        res.send(completedParcels);

      } catch (error) {
        console.error('Error loading completed parcels:', error);
        res.status(500).send({ message: 'Failed to load completed deliveries' });
      }
    });

    // POST: Create a new parcel
    app.post('/parcels', async (req, res) => {
      try {
        const newParcel = req.body;
        // newParcel.createdAt = new Date();
        const result = await parcelsCollection.insertOne(newParcel);
        res.status(201).send(result);
      } catch (error) {
        console.error('Error inserting parcel:', error);
        res.status(500).send({ message: 'Failed to create parcel' });
      }
    });

    app.patch("/parcels/:id/assign", async (req, res) => {
      const parcelId = req.params.id;
      const { riderId, riderName, riderEmail } = req.body;

      try {
        // Update parcel
        await parcelsCollection.updateOne(
          { _id: new ObjectId(parcelId) },
          {
            $set: {
              delivery_status: "rider_assigned",
              assigned_rider_id: riderId,
              assigned_rider_email: riderEmail,
              assigned_rider_name: riderName,
            },
          }
        );

        // Update rider
        await ridersCollection.updateOne(
          { _id: new ObjectId(riderId) },
          {
            $set: {
              work_status: "in_delivery",
            },
          }
        );

        res.send({ message: "Rider assigned" });
      } catch (err) {
        console.error(err);
        res.status(500).send({ message: "Failed to assign rider" });
      }
    });

    app.patch("/parcels/:id/status", async (req, res) => {
      const parcelId = req.params.id;
      const { status } = req.body;
      const updatedDoc = {
        delivery_status: status
      }

      if (status === 'in_transit') {
        updatedDoc.picked_at = new Date().toISOString()
      }
      else if (status === 'delivered') {
        updatedDoc.delivered_at = new Date().toISOString()
      }

      try {
        const result = await parcelsCollection.updateOne(
          { _id: new ObjectId(parcelId) },
          {
            $set: updatedDoc
          }
        );
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Failed to update status" });
      }
    });


    // agent st 
    app.post("/agent-requests", async (req, res) => {
      try {
        const data = {
          ...req.body,
          status: "pending"
        };
        const result = await agentRequestsCollection.insertOne(data);
        if (result.insertedId) {
          res.status(201).json({ insertedId: result.insertedId });
        } else {
          res.status(500).json({ error: "Failed to submit request" });
        }
      } catch (error) {
        console.error("POST /agent-requests error:", error);
        res.status(500).json({ error: "Failed to submit request" });
      }
    });


    app.get("/agent-requests", async (req, res) => {
      try {
        const requests = await AgentRequest.find();
        res.json(requests);
      } catch (error) {
        res.status(500).json({ error: "Failed to fetch requests" });
      }
    });

    app.patch("/agent-requests/:id/approve", async (req, res) => {
      try {
        const request = await AgentRequest.findByIdAndUpdate(req.params.id, { status: "approved" });
        if (request) {
          await User.findOneAndUpdate({ email: request.email }, { role: "agent" });
          res.json({ message: "Agent approved" });
        } else {
          res.status(404).json({ message: "Request not found" });
        }
      } catch (error) {
        res.status(500).json({ error: "Approval failed" });
      }
    });

    app.patch("/agent-requests/:id/reject", async (req, res) => {
      try {
        await AgentRequest.findByIdAndUpdate(req.params.id, { status: "rejected" });
        res.json({ message: "Agent rejected" });
      } catch (error) {
        res.status(500).json({ error: "Rejection failed" });
      }
    });
    // agent end


    //  existing route: keep this unchanged
    app.patch("/parcels/:id/status", async (req, res) => {
      const parcelId = req.params.id;
      const { status } = req.body;
      const updatedDoc = {
        delivery_status: status
      };

      if (status === 'in_transit') {
        updatedDoc.picked_at = new Date().toISOString();
      } else if (status === 'delivered') {
        updatedDoc.delivered_at = new Date().toISOString();
      }

      try {
        const result = await parcelsCollection.updateOne(
          { _id: new ObjectId(parcelId) },
          { $set: updatedDoc }
        );
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Failed to update status" });
      }
    });

    // agent end 

    app.get("/addadmin/popular", async (req, res) => {
      try {
        // Step 1: Count each successful payment individually
        const paymentCounts = await paymentsCollection.aggregate([
          {
            $match: {
              status: "completed" // Only completed payments count
            }
          },
          {
            $lookup: {
              from: "SendParcel",
              localField: "parcelId",
              foreignField: "_id",
              as: "applicationData"
            }
          },
          {
            $unwind: "$applicationData"
          },
          {
            $match: {
              "applicationData.policyId": { $exists: true, $ne: null }
            }
          },
          {
            $group: {
              _id: "$applicationData.policyId", // Group by policy ID
              paymentCount: { $sum: 1 }, // Each payment adds +1 to counter
              totalRevenue: { $sum: "$amount" },
              lastPaymentDate: { $max: "$paymentDate" }
            }
          },
          {
            $sort: { paymentCount: -1 } // Sort by highest payment count
          },
          {
            $limit: 6 // Top 6 most paid policies
          }
        ]).toArray();

        console.log("Payment counts for policies:", paymentCounts);

        // Step 2: Get policy details and add payment counts
        let topPolicies = [];

        if (paymentCounts.length > 0) {
          const policyIds = paymentCounts.map(count => {
            try {
              return new ObjectId(count._id);
            } catch (error) {
              console.log("Invalid ObjectId:", count._id);
              return null;
            }
          }).filter(id => id !== null);

          if (policyIds.length > 0) {
            topPolicies = await addadmins.find({
              _id: { $in: policyIds }
            }).toArray();

            // Add payment counting to each policy
            topPolicies = topPolicies.map(policy => {
              const paymentData = paymentCounts.find(count =>
                count._id?.toString() === policy._id.toString()
              );

              return {
                ...policy,
                paymentCount: paymentData ? paymentData.paymentCount : 0,
                salesCount: paymentData ? paymentData.paymentCount : 0, // Alias for frontend
                totalRevenue: paymentData ? paymentData.totalRevenue : 0,
                lastSale: paymentData ? paymentData.lastPaymentDate : null
              };
            });

            // Sort by payment count (descending)
            topPolicies.sort((a, b) => b.paymentCount - a.paymentCount);
          }
        }

        // Fill remaining slots with latest policies (if needed)
        if (topPolicies.length < 6) {
          const remainingCount = 6 - topPolicies.length;
          const usedIds = topPolicies.map(p => p._id);

          const additionalPolicies = await addadmins.find({
            _id: { $nin: usedIds }
          })
            .sort({ createdAt: -1 })
            .limit(remainingCount)
            .toArray();

          // Add zero counts to additional policies
          const additionalWithCount = additionalPolicies.map(policy => ({
            ...policy,
            paymentCount: 0,
            salesCount: 0,
            totalRevenue: 0,
            lastSale: null
          }));

          topPolicies = [...topPolicies, ...additionalWithCount];
        }

        console.log(`Returning ${topPolicies.length} popular policies with payment counts`);
        res.send(topPolicies);

      } catch (error) {
        console.error("Error fetching popular policies:", error);
        res.status(500).send({
          message: "Failed to fetch popular policies",
          error: error.message
        });
      }
    });

    // All policies with individual payment counts
    app.get("/addadmin", async (req, res) => {
      try {
        const allPolicies = await addadmins.find({})
          .sort({ createdAt: -1 })
          .toArray();

        // Add payment count to each policy individually
        const policiesWithCounts = await Promise.all(
          allPolicies.map(async (policy) => {
            // Count completed payments for this specific policy
            const paymentCount = await paymentsCollection.aggregate([
              {
                $match: { status: "completed" }
              },
              {
                $lookup: {
                  from: "SendParcel",
                  localField: "parcelId",
                  foreignField: "_id",
                  as: "applicationData"
                }
              },
              {
                $unwind: "$applicationData"
              },
              {
                $match: {
                  "applicationData.policyId": policy._id.toString()
                }
              },
              {
                $count: "totalPayments"
              }
            ]).toArray();

            const count = paymentCount.length > 0 ? paymentCount[0].totalPayments : 0;

            // Get total revenue for this policy
            const revenueData = await paymentsCollection.aggregate([
              {
                $match: { status: "completed" }
              },
              {
                $lookup: {
                  from: "SendParcel",
                  localField: "parcelId",
                  foreignField: "_id",
                  as: "applicationData"
                }
              },
              {
                $unwind: "$applicationData"
              },
              {
                $match: {
                  "applicationData.policyId": policy._id.toString()
                }
              },
              {
                $group: {
                  _id: null,
                  totalRevenue: { $sum: "$amount" }
                }
              }
            ]).toArray();

            const revenue = revenueData.length > 0 ? revenueData[0].totalRevenue : 0;

            return {
              ...policy,
              paymentCount: count,
              salesCount: count,
              totalRevenue: revenue,
              applicationCount: count // Keep for compatibility
            };
          })
        );

        console.log(`Returning ${policiesWithCounts.length} policies with payment counts`);
        res.send(policiesWithCounts);

      } catch (error) {
        console.error("Error fetching all policies:", error);
        res.status(500).send({
          message: "Failed to fetch all policies",
          error: error.message
        });
      }
    });

    // API: GET /allpolicies
    app.get('/allpolicies', async (req, res) => {
      try {
        const allPolicies = await addadmins
          .find({})
          .sort({ createdAt: -1 })
          .toArray();

        res.json(allPolicies);
      } catch (error) {
        console.error('Failed to fetch policies:', error);
        res.status(500).json({ error: 'Failed to fetch policies' });
      }
    });



    // UPDATE policy by ID
    app.put('/policies/:id', async (req, res) => {
      const { id } = req.params;
      const updatedPolicy = req.body;

      if (updatedPolicy._id) {
        delete updatedPolicy._id;
      }

      try {
        const result = await addadmins.updateOne(
          { _id: new ObjectId(id) },
          { $set: updatedPolicy }
        );

        if (result.modifiedCount === 1) {
          res.status(200).json({ message: 'Policy updated successfully' });
        } else {
          res.status(404).json({ error: 'Policy not found or no change made' });
        }
      } catch (error) {
        console.error('Error updating policy:', error);
        res.status(500).json({ error: 'Failed to update policy' });
      }
    });



    app.delete('/policies/:id', async (req, res) => {
      try {
        const id = req.params.id;
        const result = await addadmins.deleteOne({ _id: new ObjectId(id) });

        if (result.deletedCount === 0) {
          return res.status(404).json({ error: 'Policy not found' });
        }

        res.status(200).json({ message: 'Policy deleted successfully' });
      } catch (err) {
        console.error('Failed to delete policy:', err);
        res.status(500).json({ error: 'Failed to delete policy' });
      }
    });


    // Updated payment recording - increments count by 1 for each payment
    app.post('/payments', async (req, res) => {
      try {
        const { parcelId, email, amount, transactionId, paymentMethod } = req.body;

        console.log('Recording payment for counting increment:', { parcelId, email, amount, transactionId });

        // Step 1: Record payment in payments collection
        const paymentData = {
          parcelId: new ObjectId(parcelId),
          email,
          amount: parseFloat(amount),
          transactionId,
          paymentMethod,
          paymentDate: new Date(),
          status: 'completed', // Mark as completed for counting
          createdAt: new Date()
        };

        const paymentResult = await paymentsCollection.insertOne(paymentData);

        // Step 2: Update parcel payment status
        const updateResult = await amounts.updateOne(
          { _id: new ObjectId(parcelId) },
          {
            $set: {
              payment_status: 'paid',
              transactionId: transactionId,
              paymentDate: new Date(),
              paidAt: new Date()
            }
          }
        );

        // Step 3: Get policy info for logging
        const parcelInfo = await amounts.findOne({ _id: new ObjectId(parcelId) });

        if (parcelInfo && parcelInfo.policyId) {
          console.log(`Payment counted for policy ${parcelInfo.policyId}. New payment recorded.`);

          // Optional: Get updated count for this policy
          const updatedCount = await paymentsCollection.aggregate([
            {
              $match: { status: "completed" }
            },
            {
              $lookup: {
                from: "SendParcel",
                localField: "parcelId",
                foreignField: "_id",
                as: "applicationData"
              }
            },
            {
              $unwind: "$applicationData"
            },
            {
              $match: {
                "applicationData.policyId": parcelInfo.policyId
              }
            },
            {
              $count: "totalPayments"
            }
          ]).toArray();

          const newCount = updatedCount.length > 0 ? updatedCount[0].totalPayments : 1;
          console.log(`Policy ${parcelInfo.policyId} now has ${newCount} payments`);
        }

        console.log('Payment recorded and counting updated:', { paymentResult, updateResult });

        if (paymentResult.insertedId && updateResult.modifiedCount > 0) {
          res.send({
            insertedId: paymentResult.insertedId,
            message: 'Payment recorded and count incremented successfully',
            parcelUpdated: true
          });
        } else {
          res.status(400).send({ message: 'Failed to record payment or update parcel' });
        }

      } catch (error) {
        console.error('Payment recording error:', error);
        res.status(500).send({
          message: 'Payment recording failed',
          error: error.message
        });
      }
    });

    // Get real-time payment count for a specific policy
    app.get("/addadmin/:id/payment-count", async (req, res) => {
      try {
        const policyId = req.params.id;

        // Count completed payments for this policy
        const paymentStats = await paymentsCollection.aggregate([
          {
            $match: { status: "completed" }
          },
          {
            $lookup: {
              from: "SendParcel",
              localField: "parcelId",
              foreignField: "_id",
              as: "applicationData"
            }
          },
          {
            $unwind: "$applicationData"
          },
          {
            $match: {
              "applicationData.policyId": policyId
            }
          },
          {
            $group: {
              _id: null,
              paymentCount: { $sum: 1 },
              totalRevenue: { $sum: "$amount" },
              avgAmount: { $avg: "$amount" },
              lastPayment: { $max: "$paymentDate" }
            }
          }
        ]).toArray();

        const stats = paymentStats.length > 0 ? paymentStats[0] : {
          paymentCount: 0,
          totalRevenue: 0,
          avgAmount: 0,
          lastPayment: null
        };

        res.send({
          policyId,
          currentCount: stats.paymentCount,
          totalRevenue: stats.totalRevenue,
          averageAmount: stats.avgAmount,
          lastPaymentDate: stats.lastPayment
        });

      } catch (error) {
        console.error("Error fetching payment count:", error);
        res.status(500).send({
          message: "Failed to fetch payment count",
          error: error.message
        });
      }
    });

    // Update SendParcel to properly link policy ID
    app.post("/SendParcel", async (req, res) => {
      try {
        const data = req.body;
        const applicationData = {
          ...data,
          applicationId: `APP-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          submissionDate: new Date().toISOString(),
          creation_date: new Date().toISOString(),
          // Ensure policy ID is properly stored for counting
          policyId: data.policyId || data.selectedPolicyId || null,
          paymentStatus: 'pending' // Initial status
        };

        const result = await amounts.insertOne(applicationData);

        if (result.insertedId) {
          res.send({
            insertedId: result.insertedId,
            message: "Application submitted successfully",
            applicationId: applicationData.applicationId
          });
        } else {
          res.status(500).send({ message: "Failed to submit application" });
        }

      } catch (error) {
        console.error("Error inserting application:", error);
        res.status(500).send({
          message: "Internal server error",
          error: error.message
        });
      }
    });

    // All policies endpoint - unchanged
    app.get("/addadmin", async (req, res) => {
      try {
        const options = {
          sort: { createdAt: -1 }, // Latest first
        };

        const allPolicies = await addadmins.find({}, options).toArray();

        // Add application count to all policies
        const policiesWithCount = await Promise.all(
          allPolicies.map(async (policy) => {
            const applicationCount = await amounts.countDocuments({
              policyId: policy._id.toString()
            });

            return {
              ...policy,
              applicationCount: applicationCount || 0
            };
          })
        );

        console.log("All policies response:", policiesWithCount.length);
        res.send(policiesWithCount);

      } catch (error) {
        console.error("Error fetching all policies:", error);
        res.status(500).send({
          message: "Failed to fetch all policies",
          error: error.message
        });
      }
    });

    // Update SendParcel to include policyId reference
    app.post("/SendParcel", async (req, res) => {
      try {
        const data = req.body;

        // Add unique identifier and timestamp
        const applicationData = {
          ...data,
          applicationId: `APP-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          submissionDate: new Date().toISOString(),
          creation_date: new Date().toISOString(),
          // Add policy reference if provided
          policyId: data.policyId || null,
        };

        const result = await amounts.insertOne(applicationData);

        if (result.insertedId) {
          res.send({
            insertedId: result.insertedId,
            message: "Application submitted successfully",
            applicationId: applicationData.applicationId
          });
        } else {
          res.status(500).send({ message: "Failed to submit application" });
        }

      } catch (error) {
        console.error("Error inserting application:", error);
        res.status(500).send({
          message: "Internal server error",
          error: error.message
        });
      }
    });

    // Get policy application statistics
    app.get("/addadmin/:id/stats", async (req, res) => {
      try {
        const policyId = req.params.id;

        if (!ObjectId.isValid(policyId)) {
          return res.status(400).send({ message: "Invalid policy ID format" });
        }

        const applicationCount = await amounts.countDocuments({
          policyId: policyId
        });

        const recentApplications = await amounts.find({
          policyId: policyId
        })
          .sort({ creation_date: -1 })
          .limit(5)
          .toArray();

        res.send({
          policyId,
          applicationCount,
          recentApplications: recentApplications.map(app => ({
            id: app._id,
            email: app.email,
            submissionDate: app.submissionDate,
            status: app.payment_status || 'pending'
          }))
        });

      } catch (error) {
        console.error("Error fetching policy stats:", error);
        res.status(500).send({
          message: "Failed to fetch policy statistics",
          error: error.message
        });
      }
    });
    // my st 
    app.post('/addadmin', async (req, res) => {
      try {
        const policy = req.body;
        const result = await addadmins.insertOne(policy);
        res.status(201).send(result);
      } catch (error) {
        res.status(500).send({ message: 'Failed to add addadmin', error });
      }
    });

    // GET: All policies (optional, for frontend list)
    app.get('/addadmin', async (req, res) => {
      try {
        const result = await addadmins.find().toArray();
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: 'Failed to fetch addadmin', error });
      }
    });

    app.get('/addadmin/:id', async (req, res) => {
      const id = req.params.id;

      try {
        const policy = await addadmins.findOne({ _id: new ObjectId(id) });

        if (!policy) {
          return res.status(404).send({ message: 'Policy not found' });
        }

        res.send(policy);
      } catch (error) {
        res.status(500).send({ message: 'Failed to fetch policy', error });
      }
    });

    // my end
    app.patch("/parcels/:id/cashout", async (req, res) => {
      const id = req.params.id;
      const result = await parcelsCollection.updateOne(
        { _id: new ObjectId(id) },
        {
          $set: {
            cashout_status: "cashed_out",
            cashed_out_at: new Date()
          }
        }
      );
      res.send(result);
    });


    app.delete('/parcels/:id', async (req, res) => {
      try {
        const id = req.params.id;

        const result = await parcelsCollection.deleteOne({ _id: new ObjectId(id) });

        res.send(result);
      } catch (error) {
        console.error('Error deleting parcel:', error);
        res.status(500).send({ message: 'Failed to delete parcel' });
      }
    });

    app.get("/trackings/:trackingId", async (req, res) => {
      const trackingId = req.params.trackingId;

      const updates = await trackingsCollection
        .find({ tracking_id: trackingId })
        .sort({ timestamp: 1 }) // sort by time ascending
        .toArray();

      res.json(updates);
    });

    app.post("/trackings", async (req, res) => {
      const update = req.body;

      update.timestamp = new Date(); // ensure correct timestamp
      if (!update.tracking_id || !update.status) {
        return res.status(400).json({ message: "tracking_id and status are required." });
      }

      const result = await trackingsCollection.insertOne(update);
      res.status(201).json(result);
    });

    app.post('/riders', async (req, res) => {
      const rider = req.body;
      const result = await ridersCollection.insertOne(rider);
      res.send(result);
    })

    app.get("/riders/pending", verifyFBToken, verifyAdmin, async (req, res) => {
      try {
        const pendingRiders = await ridersCollection
          .find({ status: "pending" })
          .toArray();

        res.send(pendingRiders);
      } catch (error) {
        console.error("Failed to load pending riders:", error);
        res.status(500).send({ message: "Failed to load pending riders" });
      }
    });

    app.get("/riders/active", verifyFBToken, verifyAdmin, async (req, res) => {
      const result = await ridersCollection.find({ status: "active" }).toArray();
      res.send(result);
    });

    app.get("/riders/available", async (req, res) => {
      const { district } = req.query;

      try {
        const riders = await ridersCollection
          .find({
            district,

          })
          .toArray();

        res.send(riders);
      } catch (err) {
        res.status(500).send({ message: "Failed to load riders" });
      }
    });

    app.patch("/riders/:id/status", async (req, res) => {
      const { id } = req.params;
      const { status, email } = req.body;
      const query = { _id: new ObjectId(id) }
      const updateDoc = {
        $set:
        {
          status
        }
      }

      try {
        const result = await ridersCollection.updateOne(
          query, updateDoc

        );

        // update user role for accepting rider
        if (status === 'active') {
          const userQuery = { email };
          const userUpdateDoc = {
            $set: {
              role: 'rider'
            }
          };
          const roleResult = await usersCollection.updateOne(userQuery, userUpdateDoc)
          console.log(roleResult.modifiedCount)
        }

        res.send(result);
      } catch (err) {
        res.status(500).send({ message: "Failed to update rider status" });
      }
    });


    app.post("/tracking", async (req, res) => {
      const { tracking_id, parcel_id, status, message, updated_by = '' } = req.body;

      const log = {
        tracking_id,
        parcel_id: parcel_id ? new ObjectId(parcel_id) : undefined,
        status,
        message,
        time: new Date(),
        updated_by,
      };

      const result = await trackingCollection.insertOne(log);
      res.send({ success: true, insertedId: result.insertedId });
    });


    // GET: Fetch payment history (already protected)
    app.get('/payments', async (req, res) => {
      try {
        const userEmail = req.query.email;
        console.log('decoded', req.decoded);
        console.log(userEmail);

        const query = userEmail ? { email: userEmail } : {};
        const options = { sort: { paid_at: -1 } };

        const payments = await paymentsCollection.find(query, options).toArray();
        res.send(payments);
      } catch (error) {
        console.error('Error fetching payment history:', error);
        res.status(500).send({ message: 'Failed to get payments' });
      }
    });


    // Payment Intent Creation API - এটি আপনার existing server code এ যোগ করুন
    app.post('/create-payment-intent', async (req, res) => {
      try {
        const { amountInCents, parcelId } = req.body;

        console.log('Creating payment intent for:', { amountInCents, parcelId });

        // Minimum amount check for Stripe (50 cents minimum)
        const minimumAmount = 50; // 50 cents in USD
        const finalAmount = Math.max(amountInCents, minimumAmount);

        if (finalAmount < minimumAmount) {
          return res.status(400).send({
            message: 'Payment amount too low',
            error: `Minimum payment amount is 50 cents. Current amount: ${amountInCents} cents`
          });
        }

        // Verify parcel exists
        const parcel = await amounts.findOne({ _id: new ObjectId(parcelId) });
        if (!parcel) {
          return res.status(404).send({ message: 'Parcel not found' });
        }

        // Create payment intent with Stripe
        const paymentIntent = await stripe.paymentIntents.create({
          amount: finalAmount, // Amount in cents
          currency: 'usd', // Stripe requires USD for international payments
          metadata: {
            parcelId: parcelId.toString(),
            originalAmount: amountInCents.toString()
          }
        });

        res.send({
          clientSecret: paymentIntent.client_secret,
          amount: finalAmount
        });

      } catch (error) {
        console.error('Payment intent creation error:', error);
        res.status(500).send({
          message: 'Payment intent creation failed',
          error: error.message
        });
      }
    });

    // Payments Recording API - এটিও যোগ করুন
    app.post('/payments', async (req, res) => {
      try {
        const { parcelId, email, amount, transactionId, paymentMethod } = req.body;

        console.log('Recording payment:', { parcelId, email, amount, transactionId });

        // Record payment in payments collection
        const paymentData = {
          parcelId,
          email,
          amount: parseFloat(amount),
          transactionId,
          paymentMethod,
          paymentDate: new Date(),
          status: 'completed'
        };

        const paymentResult = await paymentsCollection.insertOne(paymentData);

        // Update parcel payment status
        const updateResult = await amounts.updateOne(
          { _id: new ObjectId(parcelId) },
          {
            $set: {
              payment_status: 'paid',
              transactionId: transactionId,
              paymentDate: new Date()
            }
          }
        );

        console.log('Payment recorded and parcel updated:', { paymentResult, updateResult });

        if (paymentResult.insertedId && updateResult.modifiedCount > 0) {
          res.send({
            insertedId: paymentResult.insertedId,
            message: 'Payment recorded successfully',
            parcelUpdated: true
          });
        } else {
          res.status(400).send({ message: 'Failed to record payment or update parcel' });
        }

      } catch (error) {
        console.error('Payment recording error:', error);
        res.status(500).send({
          message: 'Payment recording failed',
          error: error.message
        });
      }
    });

  } finally {

  }
}
run().catch(console.dir);



// Sample route
app.get('/', (req, res) => {
  res.send('Parcel Server is running');
});

// Start the server
app.listen(port, () => {
  console.log(`Server is listening on port ${port}`);
});