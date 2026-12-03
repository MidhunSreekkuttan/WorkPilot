import express from 'express'
import 'dotenv/config'

const app = express()

const PORT = 3000

app.get("/", (_, res) => res.send("hello"))

app.listen(PORT, () => console.log(`http://localhost:${PORT}`))