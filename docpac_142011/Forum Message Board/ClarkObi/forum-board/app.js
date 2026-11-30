const dotenv=require('dotenv');
const express=require('express');
const app=Express();
app.set('view engine' ,'ejs');
app.use(express.static('public'));
app.use(express.urlencoded({extended:false}))
app.use(process.env.PORT)